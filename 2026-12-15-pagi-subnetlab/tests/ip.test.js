import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIPv4, intToIPv4, parseCIDR, maskFromPrefix, prefixFromMask, analyze,
  usableHosts, prefixForHosts, splitSubnets, prefixForSubnetCount,
  contains, overlaps, summarize, binaryOctets, addressScope, ipClass,
} from '../js/ip.js';

test('parseIPv4 dan intToIPv4 bolak-balik', () => {
  assert.equal(intToIPv4(parseIPv4('192.168.1.10')), '192.168.1.10');
  assert.equal(parseIPv4('0.0.0.0'), 0);
  assert.equal(parseIPv4('255.255.255.255'), 0xffffffff);
  assert.equal(intToIPv4(0x0a000001), '10.0.0.1');
});

test('parseIPv4 menolak input rusak', () => {
  for (const bad of ['256.1.1.1', '192.168.1', '192.168.1.1.1', 'a.b.c.d', '192.168.01.1', '', '1.2.3.-1']) {
    assert.throws(() => parseIPv4(bad), Error, bad);
  }
});

test('maskFromPrefix / prefixFromMask konsisten untuk semua prefix', () => {
  for (let p = 0; p <= 32; p++) assert.equal(prefixFromMask(maskFromPrefix(p)), p);
  assert.equal(intToIPv4(maskFromPrefix(26)), '255.255.255.192');
  assert.equal(intToIPv4(maskFromPrefix(22)), '255.255.252.0');
});

test('prefixFromMask menolak mask tidak kontigu', () => {
  assert.throws(() => prefixFromMask(parseIPv4('255.0.255.0')), /tidak kontigu/);
  assert.throws(() => parseCIDR('192.168.1.1 255.255.0.255'), /tidak kontigu/);
});

test('parseCIDR menerima format CIDR, mask dotted, dan IP polos', () => {
  assert.deepEqual(parseCIDR('192.168.1.10/26'), { ip: parseIPv4('192.168.1.10'), prefix: 26 });
  assert.equal(parseCIDR('192.168.1.10 255.255.255.192').prefix, 26);
  assert.equal(parseCIDR('192.168.1.10').prefix, 32);
  assert.throws(() => parseCIDR('192.168.1.10/33'));
  assert.throws(() => parseCIDR('192.168.1.10/-1'));
  assert.throws(() => parseCIDR(''));
});

test('analyze /26 menghitung network, broadcast, rentang host', () => {
  const info = analyze('192.168.10.77/26');
  assert.equal(info.network, '192.168.10.64');
  assert.equal(info.broadcast, '192.168.10.127');
  assert.equal(info.firstHost, '192.168.10.65');
  assert.equal(info.lastHost, '192.168.10.126');
  assert.equal(info.netmask, '255.255.255.192');
  assert.equal(info.wildcard, '0.0.0.63');
  assert.equal(info.usableHosts, 62);
  assert.equal(info.cidr, '192.168.10.64/26');
  assert.equal(info.scope, 'Privat (RFC 1918)');
});

test('analyze menangani /31, /32, dan /0 secara khusus', () => {
  const p2p = analyze('10.0.0.0/31');
  assert.equal(p2p.usableHosts, 2);
  assert.equal(p2p.firstHost, '10.0.0.0');
  assert.equal(p2p.lastHost, '10.0.0.1');
  const host = analyze('10.0.0.5/32');
  assert.equal(host.usableHosts, 1);
  assert.equal(host.network, host.broadcast);
  const all = analyze('1.2.3.4/0');
  assert.equal(all.network, '0.0.0.0');
  assert.equal(all.broadcast, '255.255.255.255');
  assert.equal(all.totalAddresses, 4294967296);
});

test('analyze menandai alamat network dan broadcast', () => {
  assert.equal(analyze('192.168.1.0/24').isNetworkAddress, true);
  assert.equal(analyze('192.168.1.255/24').isBroadcastAddress, true);
  assert.equal(analyze('192.168.1.1/24').isNetworkAddress, false);
});

test('usableHosts dan prefixForHosts', () => {
  assert.equal(usableHosts(24), 254);
  assert.equal(usableHosts(30), 2);
  assert.equal(prefixForHosts(1), 32);
  assert.equal(prefixForHosts(2), 31);
  assert.equal(prefixForHosts(60), 26);
  assert.equal(prefixForHosts(62), 26);
  assert.equal(prefixForHosts(63), 25);
  assert.equal(prefixForHosts(254), 24);
  assert.throws(() => prefixForHosts(0));
});

test('kelas dan scope alamat', () => {
  assert.equal(ipClass(parseIPv4('10.0.0.1')), 'A');
  assert.equal(ipClass(parseIPv4('172.16.0.1')), 'B');
  assert.equal(ipClass(parseIPv4('192.168.0.1')), 'C');
  assert.equal(addressScope(parseIPv4('127.0.0.1')), 'Loopback');
  assert.equal(addressScope(parseIPv4('169.254.1.1')), 'Link-local (APIPA)');
  assert.equal(addressScope(parseIPv4('8.8.8.8')), 'Publik');
  assert.equal(addressScope(parseIPv4('172.32.0.1')), 'Publik'); // di luar 172.16/12
});

test('contains dan overlaps', () => {
  assert.equal(contains('192.168.1.0/24', '192.168.1.200'), true);
  assert.equal(contains('192.168.1.0/24', '192.168.2.1'), false);
  assert.equal(overlaps('10.0.0.0/8', '10.5.0.0/16'), true);
  assert.equal(overlaps('192.168.1.0/25', '192.168.1.128/25'), false);
  assert.equal(overlaps('192.168.1.0/25', '192.168.1.64/26'), true);
});

test('summarize mencari blok bersama terkecil', () => {
  assert.equal(summarize('192.168.1.0', '192.168.1.128').cidr, '192.168.1.0/24');
  assert.equal(summarize('10.0.0.5', '10.0.0.5').cidr, '10.0.0.5/32');
  assert.equal(summarize('172.16.0.1', '172.31.255.1').prefix, 12);
});

test('binaryOctets', () => {
  assert.deepEqual(binaryOctets(parseIPv4('192.168.1.1')),
    ['11000000', '10101000', '00000001', '00000001']);
});

test('splitSubnets /24 ke /27 menghasilkan 8 subnet berurutan', () => {
  const result = splitSubnets('192.168.1.0/24', 27);
  assert.equal(result.totalSubnets, 8);
  assert.equal(result.hostsPerSubnet, 30);
  assert.equal(result.subnets[0].cidr, '192.168.1.0/27');
  assert.equal(result.subnets[1].cidr, '192.168.1.32/27');
  assert.equal(result.subnets[7].broadcast, '192.168.1.255');
  assert.equal(result.truncated, false);
});

test('splitSubnets menolak prefix lebih kecil dan membatasi baris', () => {
  assert.throws(() => splitSubnets('192.168.1.0/24', 23), /memperbesar/);
  const big = splitSubnets('10.0.0.0/8', 24, 10);
  assert.equal(big.totalSubnets, 65536);
  assert.equal(big.subnets.length, 10);
  assert.equal(big.truncated, true);
});

test('prefixForSubnetCount', () => {
  assert.equal(prefixForSubnetCount(24, 1), 24);
  assert.equal(prefixForSubnetCount(24, 6), 27);
  assert.equal(prefixForSubnetCount(24, 8), 27);
  assert.equal(prefixForSubnetCount(24, 9), 28);
  assert.throws(() => prefixForSubnetCount(30, 100));
});
