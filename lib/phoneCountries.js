// Phone country codes, shared by the public booking form and the studio's client editor.

export function detectCountry() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz.startsWith('Australia/'))             return 'AU';
    if (tz.startsWith('Pacific/Auckland') || tz === 'Pacific/Chatham') return 'NZ';
    const map = {
      'Europe/London': 'GB',    'Europe/Paris': 'FR',     'Europe/Berlin': 'DE',
      'Europe/Vienna': 'AT',    'Europe/Brussels': 'BE',  'Europe/Athens': 'GR',
      'Europe/Dublin': 'IE',    'Europe/Rome': 'IT',      'Europe/Amsterdam': 'NL',
      'Europe/Oslo': 'NO',      'Europe/Warsaw': 'PL',    'Europe/Lisbon': 'PT',
      'Europe/Moscow': 'RU',    'Europe/Madrid': 'ES',    'Europe/Stockholm': 'SE',
      'Europe/Zurich': 'CH',    'Europe/Istanbul': 'TR',  'Europe/Helsinki': 'FI',
      'Europe/Copenhagen': 'DK',
      'Asia/Tokyo': 'JP',       'Asia/Seoul': 'KR',       'Asia/Shanghai': 'CN',
      'Asia/Hong_Kong': 'HK',   'Asia/Singapore': 'SG',   'Asia/Taipei': 'TW',
      'Asia/Bangkok': 'TH',     'Asia/Jakarta': 'ID',     'Asia/Kolkata': 'IN',
      'Asia/Kuala_Lumpur': 'MY','Asia/Manila': 'PH',      'Asia/Riyadh': 'SA',
      'Asia/Dubai': 'AE',       'Asia/Jerusalem': 'IL',
      'America/Sao_Paulo': 'BR','America/Mexico_City': 'MX',
      'America/Toronto': 'CA',  'America/Vancouver': 'CA','America/Winnipeg': 'CA',
      'America/Edmonton': 'CA', 'America/Halifax': 'CA',  'America/St_Johns': 'CA',
      'Africa/Johannesburg': 'ZA',
    };
    if (map[tz]) return map[tz];
    if (tz.startsWith('America/')) return 'US';
  } catch {}
  return 'US';
}

export const COUNTRIES = [
  { id: 'AU', flag: '🇦🇺', name: 'Australia',      dial: '+61'  },
  { id: 'AT', flag: '🇦🇹', name: 'Austria',        dial: '+43'  },
  { id: 'BE', flag: '🇧🇪', name: 'Belgium',        dial: '+32'  },
  { id: 'BR', flag: '🇧🇷', name: 'Brazil',         dial: '+55'  },
  { id: 'CA', flag: '🇨🇦', name: 'Canada',         dial: '+1'   },
  { id: 'CN', flag: '🇨🇳', name: 'China',          dial: '+86'  },
  { id: 'DK', flag: '🇩🇰', name: 'Denmark',        dial: '+45'  },
  { id: 'FI', flag: '🇫🇮', name: 'Finland',        dial: '+358' },
  { id: 'FR', flag: '🇫🇷', name: 'France',         dial: '+33'  },
  { id: 'DE', flag: '🇩🇪', name: 'Germany',        dial: '+49'  },
  { id: 'GR', flag: '🇬🇷', name: 'Greece',         dial: '+30'  },
  { id: 'HK', flag: '🇭🇰', name: 'Hong Kong',      dial: '+852' },
  { id: 'IN', flag: '🇮🇳', name: 'India',          dial: '+91'  },
  { id: 'ID', flag: '🇮🇩', name: 'Indonesia',      dial: '+62'  },
  { id: 'IE', flag: '🇮🇪', name: 'Ireland',        dial: '+353' },
  { id: 'IL', flag: '🇮🇱', name: 'Israel',         dial: '+972' },
  { id: 'IT', flag: '🇮🇹', name: 'Italy',          dial: '+39'  },
  { id: 'JP', flag: '🇯🇵', name: 'Japan',          dial: '+81'  },
  { id: 'KR', flag: '🇰🇷', name: 'South Korea',    dial: '+82'  },
  { id: 'MY', flag: '🇲🇾', name: 'Malaysia',       dial: '+60'  },
  { id: 'MX', flag: '🇲🇽', name: 'Mexico',         dial: '+52'  },
  { id: 'NL', flag: '🇳🇱', name: 'Netherlands',    dial: '+31'  },
  { id: 'NZ', flag: '🇳🇿', name: 'New Zealand',    dial: '+64'  },
  { id: 'NO', flag: '🇳🇴', name: 'Norway',         dial: '+47'  },
  { id: 'PH', flag: '🇵🇭', name: 'Philippines',    dial: '+63'  },
  { id: 'PL', flag: '🇵🇱', name: 'Poland',         dial: '+48'  },
  { id: 'PT', flag: '🇵🇹', name: 'Portugal',       dial: '+351' },
  { id: 'RU', flag: '🇷🇺', name: 'Russia',         dial: '+7'   },
  { id: 'SA', flag: '🇸🇦', name: 'Saudi Arabia',   dial: '+966' },
  { id: 'SG', flag: '🇸🇬', name: 'Singapore',      dial: '+65'  },
  { id: 'ZA', flag: '🇿🇦', name: 'South Africa',   dial: '+27'  },
  { id: 'ES', flag: '🇪🇸', name: 'Spain',          dial: '+34'  },
  { id: 'SE', flag: '🇸🇪', name: 'Sweden',         dial: '+46'  },
  { id: 'CH', flag: '🇨🇭', name: 'Switzerland',    dial: '+41'  },
  { id: 'TW', flag: '🇹🇼', name: 'Taiwan',         dial: '+886' },
  { id: 'TH', flag: '🇹🇭', name: 'Thailand',       dial: '+66'  },
  { id: 'TR', flag: '🇹🇷', name: 'Turkey',         dial: '+90'  },
  { id: 'AE', flag: '🇦🇪', name: 'UAE',            dial: '+971' },
  { id: 'GB', flag: '🇬🇧', name: 'United Kingdom', dial: '+44'  },
  { id: 'US', flag: '🇺🇸', name: 'United States',  dial: '+1'   },
  { id: 'VN', flag: '🇻🇳', name: 'Vietnam',        dial: '+84'  },
];

// Then every other country and territory ("AC247" = code AC, +247; from libphonenumber),
// by name, so clients anywhere can give their number.
const ALL_DIAL_CODES = 'AC247,AD376,AE971,AF93,AG1,AI1,AL355,AM374,AO244,AR54,AS1,AT43,AU61,AW297,AX358,AZ994,BA387,BB1,BD880,BE32,BF226,BG359,BH973,BI257,BJ229,BL590,BM1,BN673,BO591,BQ599,BR55,BS1,BT975,BW267,BY375,BZ501,CA1,CC61,CD243,CF236,CG242,CH41,CI225,CK682,CL56,CM237,CN86,CO57,CR506,CU53,CV238,CW599,CX61,CY357,CZ420,DE49,DJ253,DK45,DM1,DO1,DZ213,EC593,EE372,EG20,EH212,ER291,ES34,ET251,FI358,FJ679,FK500,FM691,FO298,FR33,GA241,GB44,GD1,GE995,GF594,GG44,GH233,GI350,GL299,GM220,GN224,GP590,GQ240,GR30,GT502,GU1,GW245,GY592,HK852,HN504,HR385,HT509,HU36,ID62,IE353,IL972,IM44,IN91,IO246,IQ964,IR98,IS354,IT39,JE44,JM1,JO962,JP81,KE254,KG996,KH855,KI686,KM269,KN1,KP850,KR82,KW965,KY1,KZ7,LA856,LB961,LC1,LI423,LK94,LR231,LS266,LT370,LU352,LV371,LY218,MA212,MC377,MD373,ME382,MF590,MG261,MH692,MK389,ML223,MM95,MN976,MO853,MP1,MQ596,MR222,MS1,MT356,MU230,MV960,MW265,MX52,MY60,MZ258,NA264,NC687,NE227,NF672,NG234,NI505,NL31,NO47,NP977,NR674,NU683,NZ64,OM968,PA507,PE51,PF689,PG675,PH63,PK92,PL48,PM508,PR1,PS970,PT351,PW680,PY595,QA974,RE262,RO40,RS381,RU7,RW250,SA966,SB677,SC248,SD249,SE46,SG65,SH290,SI386,SJ47,SK421,SL232,SM378,SN221,SO252,SR597,SS211,ST239,SV503,SX1,SY963,SZ268,TA290,TC1,TD235,TG228,TH66,TJ992,TK690,TL670,TM993,TN216,TO676,TR90,TT1,TV688,TW886,TZ255,UA380,UG256,US1,UY598,UZ998,VA39,VC1,VE58,VG1,VI1,VN84,VU678,WF681,WS685,XK383,YE967,YT262,ZA27,ZM260,ZW263';
{
  let names = null;
  try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
  const listed = new Set(COUNTRIES.map(c => c.id));
  const flag = code => code.replace(/[A-Z]/g, ch => String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 65));
  const more = ALL_DIAL_CODES.split(',')
    .map(item => ({ id: item.slice(0, 2), dial: `+${item.slice(2)}` }))
    .filter(c => !listed.has(c.id))
    .map(c => ({ id: c.id, flag: flag(c.id), name: names?.of(c.id) || c.id, dial: c.dial }))
    .sort((a, b) => a.name.localeCompare(b.name));
  COUNTRIES.push(...more);
}

// "+61401863530" → { country: 'AU', number: '401863530' }. Numbers without a known code
// keep the studio's guess for the country and the whole number.
export function splitPhone(phone, fallback = detectCountry()) {
  const raw = String(phone ?? '').trim();
  const country = raw.startsWith('+') ? [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find(c => raw.startsWith(c.dial)) : null;
  return country ? { country: country.id, number: raw.slice(country.dial.length).trim() } : { country: fallback, number: raw };
}

// Country + local number → "+61401863530" (a leading 0 on the local number is dropped).
export function joinPhone(countryId, number) {
  const digits = String(number ?? '').replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (!digits) return '';
  const dial = COUNTRIES.find(c => c.id === countryId)?.dial ?? '';
  return `${dial}${digits}`;
}
