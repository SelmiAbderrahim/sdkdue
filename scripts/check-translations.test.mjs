import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const root=resolve(import.meta.dirname,'..');
test('translation gate rejects removed Status keys and interpolation mismatches',()=>{
  const directory=mkdtempSync(resolve(tmpdir(),'sdkdue-locales-'));
  const run=()=>spawnSync(process.execPath,[resolve(root,'scripts/check-translations.mjs')],{encoding:'utf8',env:{...process.env,SDKDUE_LOCALE_DIR:directory}});
  const change=(locale,edit)=>{
    const path=`${directory}/${locale}/channels.json`,data=JSON.parse(readFileSync(path,'utf8'));
    edit(data);writeFileSync(path,JSON.stringify(data));
  };
  try {
    cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
    let result=run();assert.equal(result.status,0,result.stderr);
    change('fr',data=>{delete data.remove.title;});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/fr\/channels.*remove\.title/);
    cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
    change('de',data=>{data.remove.description='{{wrongVariable}}';});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/interpolation/);
    cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
    for(const locale of ['en','ar','fr','de','es'])change(locale,data=>{delete data.remove.title;});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/channels-page.*missing remove\\?\.title/);
    cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
    for(const locale of ['en','ar','fr','de','es'])change(locale,data=>{delete data.types;});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/channel-form-dialog.*missing types/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('translation gate requires each locale plural category and consistent family variables',()=>{
  const directory=mkdtempSync(resolve(tmpdir(),'sdkdue-plurals-'));
  const locales=['en','ar','fr','de','es'];
  const run=()=>spawnSync(process.execPath,[resolve(root,'scripts/check-translations.mjs')],{encoding:'utf8',env:{...process.env,SDKDUE_LOCALE_DIR:directory}});
  const change=(locale,edit)=>{
    const path=`${directory}/${locale}/channels.json`,data=JSON.parse(readFileSync(path,'utf8'));
    edit(data);writeFileSync(path,JSON.stringify(data));
  };
  const reset=()=>{
    cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
    for(const locale of locales) change(locale,data=>{
      data.translationGuardFixture=Object.fromEntries(new Intl.PluralRules(locale).resolvedOptions().pluralCategories.map(category=>[`items_${category}`,`{{count}} items for {{name}} (${locale})`]));
    });
  };
  try {
    reset();let result=run();assert.equal(result.status,0,result.stderr);
    // None of these locale-specific forms exist in English, so English-key
    // parity alone cannot detect their removal.
    for(const [locale,category] of [['ar','zero'],['ar','two'],['ar','few'],['ar','many'],['fr','many'],['es','many']]) {
      reset();change(locale,data=>{delete data.translationGuardFixture[`items_${category}`];});
      result=run();assert.equal(result.status,1,`${locale}/${category}: ${result.stderr}`);
      assert.match(result.stderr,new RegExp(`${locale}/channels.*translationGuardFixture\\.items_${category}`));
    }
    reset();change('ar',data=>{data.translationGuardFixture.items_few='{{wrongCount}} items for {{name}}';});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/ar\/channels:translationGuardFixture\.items_few:.*interpolation/);
    // Keep cross-locale key parity, but break parity between one and other.
    reset();for(const locale of locales)change(locale,data=>{data.translationGuardFixture.items_one='{{count}} items';});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/en\/channels:translationGuardFixture\.items_one:.*interpolation/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('translation gate rejects untranslated text and hard-coded digits, and honours the pending ledger',()=>{
  const directory=mkdtempSync(resolve(tmpdir(),'sdkdue-untranslated-'));
  const ledgerPath=resolve(directory,'i18n-pending.json');
  const ledger=JSON.parse(readFileSync(resolve(root,'docs/i18n/i18n-pending.json'),'utf8'));
  const run=()=>spawnSync(process.execPath,[resolve(root,'scripts/check-translations.mjs')],{encoding:'utf8',env:{...process.env,SDKDUE_LOCALE_DIR:`${directory}/locales`,SDKDUE_I18N_LEDGER:ledgerPath}});
  const change=(locale,edit)=>{
    const path=`${directory}/locales/${locale}/channels.json`,data=JSON.parse(readFileSync(path,'utf8'));
    edit(data);writeFileSync(path,JSON.stringify(data));
  };
  const reset=(entries=ledger)=>{
    cpSync(resolve(root,'apps/web/public/locales'),`${directory}/locales`,{recursive:true});
    writeFileSync(ledgerPath,JSON.stringify(entries));
  };
  const english=JSON.parse(readFileSync(resolve(root,'apps/web/public/locales/en/channels.json'),'utf8'));
  try {
    reset();let result=run();assert.equal(result.status,0,result.stderr);
    // An English sentence copied into a locale fails; brand tokens alone do not.
    reset();change('es',data=>{data.remove.title=english.remove.title;});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/es\/channels:remove\.title: untranslated/);
    reset();for(const locale of ['en','fr'])change(locale,data=>{data.remove.title='Slack Webhook URL';});
    result=run();assert.equal(result.status,0,result.stderr);
    // The same copy is only a pending warning while the ledger lists the key.
    // Fixture area 99 is never used by real ledger entries.
    reset({...ledger,'channels:remove.title':{area:'99',addedBy:'fixture'}});change('es',data=>{data.remove.title=english.remove.title;});
    result=run();assert.equal(result.status,0,result.stderr);assert.match(result.stderr,/warning: pending:.*area 99: 1/);
    // A ledger key that no longer exists fails.
    reset({...ledger,'channels:translationGuard.removed':{area:'09',addedBy:'fixture'}});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/ledger: channels:translationGuard\.removed no longer exists/);
    // Arabic-Indic digits and numbers absent from English both fail.
    reset();change('ar',data=>{data.empty='٣٠ يومًا';});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/ar\/channels:empty: Arabic-Indic digits/);
    reset();change('de',data=>{data.remove.title=`${data.remove.title} 30`;});
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/de\/channels:remove\.title: hard-coded digits 30/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('translation gate keeps one term per thing',()=>{
  const directory=mkdtempSync(resolve(tmpdir(),'sdkdue-terms-'));
  const run=()=>spawnSync(process.execPath,[resolve(root,'scripts/check-translations.mjs')],{encoding:'utf8',env:{...process.env,SDKDUE_LOCALE_DIR:directory}});
  const change=(locale,namespace,edit)=>{
    const path=`${directory}/${locale}/${namespace}.json`,data=JSON.parse(readFileSync(path,'utf8'));
    edit(data);writeFileSync(path,JSON.stringify(data));
  };
  const reset=()=>cpSync(resolve(root,'apps/web/public/locales'),directory,{recursive:true});
  try {
    reset();let result=run();assert.equal(result.status,0,result.stderr);
    for(const [locale,value,message] of [
      ['es','Introduzca un nombre.',/es\/channels:termFixture: usted/],
      ['es','Elija un factor de forma.',/es\/channels:termFixture: form factor/],
      ['fr','Choisissez un type d’appareil.',/fr\/channels:termFixture: form factor/],
      ['fr','Écrivez à notre support.',/fr\/channels:termFixture: support/],
      ['de','Wählen Sie eine Geräteklasse.',/de\/channels:termFixture: form factor/],
      ['ar','اختر فئة الأجهزة.',/ar\/channels:termFixture: form factor/],
    ]) {
      reset();change(locale,'channels',data=>{data.termFixture=value;});
      for(const other of ['en','ar','fr','de','es'].filter(item=>item!==locale))change(other,'channels',data=>{data.termFixture=`fixture ${other}`;});
      result=run();assert.equal(result.status,1,`${locale}: ${value}`);assert.match(result.stderr,message);
    }
    // Words that only look alike stay legal: the reminder plan, a file format, usted on the legal pages.
    reset();
    change('fr','channels',data=>{data.termFixture='Votre plan de rappel reste actif.';});
    change('es','channels',data=>{data.termFixture='Elige el formato CSV.';});
    change('es','legal',data=>{data.termFixture='Puede contactar con nosotros si usted lo desea.';});
    for(const other of ['en','ar','de'])change(other,'channels',data=>{data.termFixture=`fixture ${other}`;});
    for(const other of ['en','ar','fr','de'])change(other,'legal',data=>{data.termFixture=`fixture ${other}`;});
    result=run();assert.equal(result.status,0,result.stderr);
    // An allowlisted key that no longer uses the word must be removed.
    reset();
    const allowlist=JSON.parse(readFileSync(`${directory}/.untranslated-allowlist.json`,'utf8'));
    allowlist.terms={...allowlist.terms,es:['channels:remove.title']};
    writeFileSync(`${directory}/.untranslated-allowlist.json`,JSON.stringify(allowlist));
    result=run();assert.equal(result.status,1);assert.match(result.stderr,/es terms entry channels:remove\.title matches no forbidden term/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});
