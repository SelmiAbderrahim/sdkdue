/**
 * Who runs this site. Every value is a build setting (`VITE_*`, see `.env.example`), because the code is the same on
 * every site and the operator is not. Nothing here has a default: a site whose operator added no details says so.
 *
 * @module lib/operator
 */

type Env = Record<string, unknown>;

export interface Operator {
	name: string;
	address: string;
	/** An ISO 3166 code such as `FR`, shown in the reader's language, or a name shown as written. */
	country: string;
}

export interface HostingProvider {
	name: string;
	/** As `Operator.country`; empty when not given. */
	country: string;
}

const setting = (env: Env, key: string) => String(env[key] ?? "").trim();

/** The address for support, privacy and legal questions, or `null`. */
export function readSupportEmail(env: Env): string | null {
	return setting(env, "VITE_SUPPORT_EMAIL") || null;
}

/** The operator, or `null` while any part of its details, the contact address included, is missing. */
export function readOperator(env: Env): Operator | null {
	const operator = { name: setting(env, "VITE_OPERATOR_NAME"), address: setting(env, "VITE_OPERATOR_ADDRESS"), country: setting(env, "VITE_OPERATOR_COUNTRY") };
	return operator.name && operator.address && operator.country && readSupportEmail(env) ? operator : null;
}

export function readHostingProvider(env: Env): HostingProvider | null {
	const name = setting(env, "VITE_HOSTING_PROVIDER");
	return name ? { name, country: setting(env, "VITE_HOSTING_COUNTRY") } : null;
}

/** The public repository of the code this site runs, or `null`. Only a web address is accepted. */
export function readSourceRepositoryUrl(env: Env): string | null {
	const value = setting(env, "VITE_SOURCE_REPOSITORY_URL");
	return /^https?:\/\/\S+$/i.test(value) ? value : null;
}

/** "Germany" for `DE` in the reader's language; anything that is not a two-letter code stays as written. */
export function countryName(country: string, language: string): string {
	if (!/^[a-z]{2}$/i.test(country)) return country;
	return new Intl.DisplayNames([language], { type: "region" }).of(country.toUpperCase()) ?? country;
}

export const SUPPORT_EMAIL = readSupportEmail(import.meta.env);
export const OPERATOR = readOperator(import.meta.env);
export const HOSTING_PROVIDER = readHostingProvider(import.meta.env);
export const SOURCE_REPOSITORY_URL = readSourceRepositoryUrl(import.meta.env);
