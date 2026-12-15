// vlsm.js — perencana alokasi VLSM (Variable Length Subnet Masking).
// Strategi klasik: urutkan kebutuhan dari terbesar, alokasikan blok
// terkecil yang muat pada alamat selaras (aligned) berikutnya.

import {
  parseCIDR, intToIPv4, networkAddress, broadcastAddress,
  blockSize, usableHosts, prefixForHosts, analyze,
} from './ip.js';

export function validateRequirements(requirements) {
  if (!Array.isArray(requirements)) throw new Error('Daftar segmen harus berupa array.');
  const names = new Set();
  return requirements.map((req, i) => {
    const name = String(req?.name ?? '').trim();
    const hosts = Number(req?.hosts);
    if (!name) throw new Error(`Segmen ke-${i + 1} belum punya nama.`);
    if (names.has(name.toLowerCase())) throw new Error(`Nama segmen "${name}" dipakai dua kali.`);
    names.add(name.toLowerCase());
    if (!Number.isInteger(hosts) || hosts < 1) {
      throw new Error(`Kebutuhan host "${name}" harus bilangan bulat ≥ 1.`);
    }
    return { id: req.id ?? `seg-${i + 1}`, name, hosts };
  });
}

function alignUp(address, size) {
  const rest = address % size;
  return rest === 0 ? address : address + (size - rest);
}

/**
 * Rencanakan alokasi `requirements` di dalam blok induk `baseText`.
 * Mengembalikan alokasi terurut ukuran menurun (urutan alokasi),
 * sisa ruang bebas sebagai daftar blok CIDR, dan statistik pemakaian.
 * Melempar Error berbahasa jelas bila blok induk tidak cukup.
 */
export function planVLSM(baseText, requirements) {
  const reqs = validateRequirements(requirements);
  const { ip, prefix } = parseCIDR(baseText);
  const baseStart = networkAddress(ip, prefix);
  const baseEnd = broadcastAddress(ip, prefix);
  const baseSize = blockSize(prefix);

  const sorted = [...reqs].sort((a, b) => b.hosts - a.hosts || a.name.localeCompare(b.name));
  const allocations = [];
  let cursor = baseStart;

  for (const req of sorted) {
    const segPrefix = prefixForHosts(req.hosts);
    const size = blockSize(segPrefix);
    const start = alignUp(cursor, size);
    const end = start + size - 1;
    if (end > baseEnd) {
      const remaining = Math.max(0, baseEnd - cursor + 1);
      throw new Error(
        `Blok ${intToIPv4(baseStart)}/${prefix} tidak cukup: segmen "${req.name}" `
        + `butuh blok /${segPrefix} (${size} alamat) tetapi sisa ruang hanya ${remaining} alamat. `
        + 'Perbesar blok induk atau kurangi kebutuhan host.',
      );
    }
    const info = analyze(`${intToIPv4(start)}/${segPrefix}`);
    allocations.push({
      id: req.id,
      name: req.name,
      requestedHosts: req.hosts,
      prefix: segPrefix,
      cidr: info.cidr,
      network: info.network,
      netmask: info.netmask,
      firstHost: info.firstHost,
      lastHost: info.lastHost,
      broadcast: info.broadcast,
      usableHosts: info.usableHosts,
      wastedHosts: info.usableHosts - req.hosts,
      utilization: req.hosts / info.usableHosts,
      start,
      end,
    });
    cursor = end + 1;
  }

  const usedAddresses = allocations.reduce((sum, a) => sum + blockSize(a.prefix), 0);
  return {
    base: `${intToIPv4(baseStart)}/${prefix}`,
    basePrefix: prefix,
    allocations,
    freeBlocks: freeBlocks(cursor, baseEnd),
    freeAddresses: baseSize - usedAddresses,
    usedAddresses,
    totalAddresses: baseSize,
    usageRatio: baseSize === 0 ? 0 : usedAddresses / baseSize,
    totalRequestedHosts: reqs.reduce((s, r) => s + r.hosts, 0),
    totalUsableHosts: allocations.reduce((s, a) => s + a.usableHosts, 0),
  };
}

/**
 * Sisa ruang [from, to] dipecah jadi blok-blok CIDR terbesar yang selaras
 * (dekomposisi biner standar) — supaya jelas blok apa yang masih bisa dipakai.
 */
export function freeBlocks(from, to) {
  const blocks = [];
  let start = from;
  while (start <= to) {
    // Blok terbesar yang selaras di `start` dan tidak melewati `to`.
    let size = start === 0 ? 2 ** 32 : start & -start; // lowbit
    while (start + size - 1 > to) size /= 2;
    const prefix = 32 - Math.log2(size);
    blocks.push({
      cidr: `${intToIPv4(start)}/${prefix}`,
      prefix,
      addresses: size,
      usableHosts: usableHosts(prefix),
      network: intToIPv4(start),
      broadcast: intToIPv4(start + size - 1),
    });
    start += size;
  }
  return blocks;
}

function csvCell(value) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function planToCSV(plan) {
  const header = ['Segmen', 'Host Dibutuhkan', 'CIDR', 'Netmask', 'Host Pertama',
    'Host Terakhir', 'Broadcast', 'Host Usable', 'Sisa Host', 'Utilisasi %'];
  const rows = plan.allocations.map((a) => [
    a.name, a.requestedHosts, a.cidr, a.netmask, a.firstHost, a.lastHost,
    a.broadcast, a.usableHosts, a.wastedHosts, (a.utilization * 100).toFixed(1),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

export function splitToCSV(result) {
  const header = ['No', 'CIDR', 'Netmask', 'Host Pertama', 'Host Terakhir', 'Broadcast', 'Host Usable'];
  const rows = result.subnets.map((s) => [
    s.index, s.cidr, s.netmask, s.firstHost, s.lastHost, s.broadcast, s.usableHosts,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

/** Ringkasan teks siap tempel ke laporan/chat. */
export function planSummaryText(plan) {
  const lines = [
    `Rencana VLSM dari blok ${plan.base} — terpakai ${(plan.usageRatio * 100).toFixed(1)}% `
    + `(${plan.usedAddresses}/${plan.totalAddresses} alamat)`,
  ];
  for (const a of plan.allocations) {
    lines.push(`- ${a.name}: ${a.cidr} (host ${a.firstHost} – ${a.lastHost}, `
      + `broadcast ${a.broadcast}, ${a.requestedHosts}/${a.usableHosts} host)`);
  }
  if (plan.freeBlocks.length) {
    lines.push(`Sisa bebas: ${plan.freeBlocks.map((b) => b.cidr).join(', ')}`);
  } else {
    lines.push('Sisa bebas: tidak ada, blok induk habis terpakai.');
  }
  return lines.join('\n');
}

/** Contoh kebutuhan kampus kecil untuk demo sekali klik. */
export const EXAMPLE_REQUIREMENTS = [
  { id: 'ex-lab', name: 'Lab Komputer', hosts: 60 },
  { id: 'ex-kelas', name: 'Ruang Kelas', hosts: 30 },
  { id: 'ex-dosen', name: 'Ruang Dosen', hosts: 14 },
  { id: 'ex-server', name: 'Server', hosts: 6 },
  { id: 'ex-wifi', name: 'Wi-Fi Tamu', hosts: 25 },
  { id: 'ex-link', name: 'Link Antar-Router', hosts: 2 },
];
