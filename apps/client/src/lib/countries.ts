import { settings } from './settings.ts';

const CODES = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW'.split(' ');
let cache: { lang: string; list: [string, string][] } | null = null;
export const countryName = (code: string) => { try { return new Intl.DisplayNames([settings.get().language], { type: 'region' }).of(code) ?? code; } catch { return code; } };
/** Country names in the chosen language, from the system. */
export const COUNTRIES = () => { const lang = settings.get().language; if (cache?.lang !== lang) cache = { lang, list: CODES.map((c): [string, string] => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], lang)) }; return cache.list; };
