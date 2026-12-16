import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';

// The WCAG 2.1 A and AA rules, and the order of the headings: a best-practice rule, which no WCAG tag brings along.
const TAGS = ['wcag2a','wcag2aa','wcag21a','wcag21aa'];
const HEADINGS = 'heading-order';

export async function accessibility(page, label) {
  const result = await new AxeBuilder({page}).options({ runOnly: { type: 'tag', values: TAGS }, rules: { [HEADINGS]: { enabled: true } } }).analyze();
  const ran = [...result.passes, ...result.violations, ...result.incomplete, ...result.inapplicable].map(rule => rule.id);
  assert.ok(ran.includes(HEADINGS) && ran.includes('color-contrast'), `${label}: the heading and contrast rules ran`);
  return { label, rules: result.passes.length, violations: result.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)})) };
}

export async function contrast(page) {
  const measurements = await page.evaluate(() => {
    const pixel = document.createElement('canvas'); pixel.width=pixel.height=1;
    const ctx=pixel.getContext('2d');
    const rgb = color => { ctx.clearRect(0,0,1,1); ctx.fillStyle=color; ctx.fillRect(0,0,1,1); return [...ctx.getImageData(0,0,1,1).data].slice(0,3); };
    const luminance = color => rgb(color).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
    const probe=document.createElement('span');document.body.append(probe);
    const rows=[];
    for (const foreground of ['muted-foreground','primary','success','warning']) for (const background of ['background','card','muted']) {
      probe.style.color=`hsl(var(--${foreground}))`;probe.style.backgroundColor=`hsl(var(--${background}))`;
      const styles=getComputedStyle(probe), a=luminance(styles.color),b=luminance(styles.backgroundColor);
      rows.push({foreground,background,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
    }
    probe.remove();return rows;
  });
  for (const row of measurements) assert.ok(row.ratio>=4.5,`${row.foreground}/${row.background}: ${row.ratio.toFixed(2)} contrast`);
  return measurements;
}
