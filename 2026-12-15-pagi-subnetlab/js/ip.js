// ip.js — logika inti IPv4 murni (tanpa DOM), diuji di tests/ip.test.js.
// Semua alamat direpresentasikan sebagai integer unsigned 32-bit.

export const MAX_IPV4 = 0xffffffff;

function fail(message) {
  throw new Error(message);
}

/** "192.168.1.10" -> 3232235786. Menolak oktet kosong, >255, nol di depan ambigu. */
export function parseIPv4(text) {
  if (typeof text !== 'string') fail('Alamat IP harus berupa teks.');
  const parts = text.trim().split('.');
  if (parts.length !== 4) fail(`Alamat IP "${text}" harus punya 4 oktet.`);
  let value = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) fail(`Oktet "${part}" tidak valid.`);
    const octet = Number(part);
    if (octet > 255) fail(`Oktet ${octet} melebihi 255.`);
    value = value * 256 + octet;
  }
  return value >>> 0;
}

export function intToIPv4(value) {
  const n = value >>> 0;
  return [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff).join('.');
}

export function isValidIPv4(text) {
  try { parseIPv4(text); return true; } catch { return false; }
}

export function checkPrefix(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    fail(`Prefix /${prefix} di luar rentang 0–32.`);
  }
  return prefix;
}

/** /26 -> 255.255.255.192 sebagai integer. */
export function maskFromPrefix(prefix) {
  checkPrefix(prefix);
  return prefix === 0 ? 0 : (MAX_IPV4 << (32 - prefix)) >>> 0;
}

/** Integer mask -> prefix; menolak mask tidak kontigu seperti 255.0.255.0. */
export function prefixFromMask(mask) {
  const n = mask >>> 0;
  let prefix = 0;
  let seenZero = false;
  for (let bit = 31; bit >= 0; bit--) {
    if ((n >>> bit) & 1) {
      if (seenZero) fail(`Subnet mask ${intToIPv4(n)} tidak kontigu.`);
      prefix++;
    } else {
      seenZero = true;
    }
  }
  return prefix;
}

/**
 * Terima "192.168.1.10/26", "192.168.1.10 255.255.255.192",
 * atau "192.168.1.10" (dianggap /32). Mengembalikan { ip, prefix } integer.
 */
export function parseCIDR(text) {
  if (typeof text !== 'string' || !text.trim()) fail('Input CIDR kosong.');
  const trimmed = text.trim();
  if (trimmed.includes('/')) {
    const [ipText, prefixText, ...rest] = trimmed.split('/');
    if (rest.length) fail(`Format CIDR "${text}" tidak valid.`);
    if (!/^\d{1,2}$/.test(prefixText.trim())) fail(`Prefix "${prefixText}" bukan angka 0–32.`);
    return { ip: parseIPv4(ipText), prefix: checkPrefix(Number(prefixText)) };
  }
  const spaced = trimmed.split(/\s+/);
  if (spaced.length === 2) {
    return { ip: parseIPv4(spaced[0]), prefix: prefixFromMask(parseIPv4(spaced[1])) };
  }
  if (spaced.length === 1) return { ip: parseIPv4(spaced[0]), prefix: 32 };
  fail(`Format "${text}" tidak dikenali. Pakai mis. 192.168.1.10/26.`);
}

export function networkAddress(ip, prefix) {
  return (ip & maskFromPrefix(prefix)) >>> 0;
}

export function broadcastAddress(ip, prefix) {
  return (networkAddress(ip, prefix) | (~maskFromPrefix(prefix) >>> 0)) >>> 0;
}

/** Jumlah alamat total dalam blok (termasuk network & broadcast). */
export function blockSize(prefix) {
  checkPrefix(prefix);
  return 2 ** (32 - prefix);
}

/**
 * Host usable: /31 = 2 (point-to-point RFC 3021), /32 = 1 (host route),
 * selain itu total - 2.
 */
export function usableHosts(prefix) {
  checkPrefix(prefix);
  if (prefix === 32) return 1;
  if (prefix === 31) return 2;
  return blockSize(prefix) - 2;
}

/** Prefix terkecil (blok terkecil) yang muat untuk `hosts` host usable. */
export function prefixForHosts(hosts) {
  if (!Number.isInteger(hosts) || hosts < 1) fail('Kebutuhan host harus bilangan bulat ≥ 1.');
  for (let prefix = 32; prefix >= 0; prefix--) {
    if (usableHosts(prefix) >= hosts) return prefix;
  }
  fail(`Kebutuhan ${hosts} host melebihi ruang IPv4.`);
}

/** Kelas historis A–E berdasarkan oktet pertama. */
export function ipClass(ip) {
  const first = (ip >>> 24) & 0xff;
  if (first < 128) return 'A';
  if (first < 192) return 'B';
  if (first < 224) return 'C';
  if (first < 240) return 'D (multicast)';
  return 'E (eksperimental)';
}

const SPECIAL_RANGES = [
  ['10.0.0.0/8', 'Privat (RFC 1918)'],
  ['172.16.0.0/12', 'Privat (RFC 1918)'],
  ['192.168.0.0/16', 'Privat (RFC 1918)'],
  ['127.0.0.0/8', 'Loopback'],
  ['169.254.0.0/16', 'Link-local (APIPA)'],
  ['100.64.0.0/10', 'CGNAT (RFC 6598)'],
  ['192.0.2.0/24', 'Dokumentasi TEST-NET-1'],
  ['198.51.100.0/24', 'Dokumentasi TEST-NET-2'],
  ['203.0.113.0/24', 'Dokumentasi TEST-NET-3'],
  ['224.0.0.0/4', 'Multicast'],
  ['240.0.0.0/4', 'Cadangan'],
  ['0.0.0.0/8', '"This network"'],
];

/** Label ruang alamat: privat, loopback, publik, dst. */
export function addressScope(ip) {
  if (ip === MAX_IPV4) return 'Broadcast terbatas (255.255.255.255)';
  for (const [cidr, label] of SPECIAL_RANGES) {
    const range = parseCIDR(cidr);
    if (networkAddress(ip, range.prefix) === range.ip) return label;
  }
  return 'Publik';
}

/** Apakah `ip` berada di dalam blok `cidrText`? */
export function contains(cidrText, ipText) {
  const { ip: base, prefix } = parseCIDR(cidrText);
  return networkAddress(parseIPv4(ipText), prefix) === networkAddress(base, prefix);
}

/** Apakah dua blok CIDR tumpang tindih? */
export function overlaps(aText, bText) {
  const a = parseCIDR(aText);
  const b = parseCIDR(bText);
  const aStart = networkAddress(a.ip, a.prefix);
  const bStart = networkAddress(b.ip, b.prefix);
  return aStart <= broadcastAddress(b.ip, b.prefix)
    && bStart <= broadcastAddress(a.ip, a.prefix);
}

/**
 * Ringkasan rute (route summarization): blok terkecil yang mencakup
 * kedua alamat — prefix bersama terpanjang dari keduanya.
 */
export function summarize(ipAText, ipBText) {
  const a = parseIPv4(ipAText);
  const b = parseIPv4(ipBText);
  const xor = (a ^ b) >>> 0;
  const prefix = xor === 0 ? 32 : 32 - (32 - Math.clz32(xor));
  const network = networkAddress(a, prefix);
  return { cidr: `${intToIPv4(network)}/${prefix}`, prefix, network: intToIPv4(network) };
}

/** ["11000000","10101000",...] untuk visualisasi bit. */
export function binaryOctets(ip) {
  return [24, 16, 8, 0].map((shift) =>
    ((ip >>> shift) & 0xff).toString(2).padStart(8, '0'));
}

/**
 * Analisis lengkap satu CIDR — semua yang ditampilkan kartu hasil.
 */
export function analyze(text) {
  const { ip, prefix } = parseCIDR(text);
  const mask = maskFromPrefix(prefix);
  const network = networkAddress(ip, prefix);
  const broadcast = broadcastAddress(ip, prefix);
  const total = blockSize(prefix);
  const usable = usableHosts(prefix);
  const firstHost = prefix >= 31 ? network : network + 1;
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1;
  return {
    input: text.trim(),
    ip: intToIPv4(ip),
    prefix,
    cidr: `${intToIPv4(network)}/${prefix}`,
    netmask: intToIPv4(mask),
    wildcard: intToIPv4(~mask >>> 0),
    network: intToIPv4(network),
    broadcast: intToIPv4(broadcast),
    firstHost: intToIPv4(firstHost),
    lastHost: intToIPv4(lastHost),
    totalAddresses: total,
    usableHosts: usable,
    hostBits: 32 - prefix,
    ipClass: ipClass(ip),
    scope: addressScope(ip),
    isNetworkAddress: ip === network,
    isBroadcastAddress: ip === broadcast && prefix < 31,
    // Posisi alamat di dalam blok, 0..1 — untuk address bar visual.
    positionInBlock: total <= 1 ? 0 : (ip - network) / (total - 1),
    binary: binaryOctets(ip),
    maskBinary: binaryOctets(mask),
  };
}

/**
 * Pecah jaringan induk ke prefix baru. Mengembalikan daftar subnet
 * (dibatasi `limit` baris pertama) + total sebenarnya.
 */
export function splitSubnets(baseText, newPrefix, limit = 256) {
  const { ip, prefix } = parseCIDR(baseText);
  checkPrefix(newPrefix);
  if (newPrefix < prefix) {
    fail(`Prefix baru /${newPrefix} lebih kecil dari induk /${prefix} — itu memperbesar, bukan memecah.`);
  }
  const count = 2 ** (newPrefix - prefix);
  const size = blockSize(newPrefix);
  const base = networkAddress(ip, prefix);
  const shown = Math.min(count, limit);
  const subnets = [];
  for (let i = 0; i < shown; i++) {
    const net = (base + i * size) >>> 0;
    const info = analyze(`${intToIPv4(net)}/${newPrefix}`);
    subnets.push({ index: i + 1, ...info });
  }
  return {
    base: `${intToIPv4(base)}/${prefix}`,
    newPrefix,
    borrowedBits: newPrefix - prefix,
    totalSubnets: count,
    truncated: count > shown,
    hostsPerSubnet: usableHosts(newPrefix),
    subnets,
  };
}

/** Prefix baru minimal agar dapat `needed` subnet dari induk `basePrefix`. */
export function prefixForSubnetCount(basePrefix, needed) {
  checkPrefix(basePrefix);
  if (!Number.isInteger(needed) || needed < 1) fail('Jumlah subnet harus bilangan bulat ≥ 1.');
  const borrowed = Math.ceil(Math.log2(needed));
  const prefix = basePrefix + borrowed;
  if (prefix > 32) fail(`${needed} subnet tidak muat dari /${basePrefix}.`);
  return prefix;
}

export function formatNumber(n) {
  return n.toLocaleString('id-ID');
}
