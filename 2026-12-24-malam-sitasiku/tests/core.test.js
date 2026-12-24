'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const SAMPLE_BIB = `
% komentar di luar entri
@string{neurips = {Advances in Neural Information Processing Systems}}
@article{lecun2015deep,
  title = {Deep {L}earning},
  author = {LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal = {Nature},
  volume = {521},
  number = {7553},
  pages = {436--444},
  year = {2015},
  doi = {10.1038/nature14539}
}
@inproceedings{vaswani2017,
  title = "Attention Is All You Need",
  author = "Vaswani, Ashish and Shazeer, Noam",
  booktitle = {NeurIPS},
  year = 2017,
  pages = {5998--6008}
}
@book{goodfellow2016,
  title = {Deep Learning},
  author = {Goodfellow, Ian and Bengio, Yoshua and Courville, Aaron},
  publisher = {MIT Press},
  year = {2016}
}`;

test('parseBibTeX: tipe, key, penulis Last-First, halaman --, abaikan @string', () => {
  const { entries, errors } = C.parseBibTeX(SAMPLE_BIB);
  assert.equal(errors.length, 0);
  assert.equal(entries.length, 3);
  const a = entries[0];
  assert.equal(a.type, 'article');
  assert.equal(a.key, 'lecun2015deep');
  assert.deepEqual(a.authors, ['Yann LeCun', 'Yoshua Bengio', 'Geoffrey Hinton']);
  assert.equal(a.title, 'Deep Learning');
  assert.equal(a.venue, 'Nature');
  assert.equal(a.pages, '436–444');
  assert.equal(a.year, 2015);
  assert.equal(entries[1].venue, 'NeurIPS');
  assert.equal(entries[2].publisher, 'MIT Press');
});

test('parseBibTeX: kurung bersarang tidak memotong entri, entri tak tertutup dilaporkan', () => {
  const { entries } = C.parseBibTeX('@misc{x, title={Studi {NLP} untuk {Bahasa} Indonesia}, year={2024}}');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'Studi NLP untuk Bahasa Indonesia');
  const bad = C.parseBibTeX('@article{y, title={Tidak tertutup');
  assert.equal(bad.entries.length, 0);
  assert.ok(bad.errors.length >= 1);
});

test('round-trip BibTeX: ekspor lalu impor menghasilkan data yang sama', () => {
  const first = C.parseBibTeX(SAMPLE_BIB).entries;
  const second = C.parseBibTeX(C.exportBibTeX(first)).entries;
  assert.equal(second.length, first.length);
  assert.equal(second[0].title, first[0].title);
  assert.deepEqual(second[0].authors, first[0].authors);
  assert.equal(second[0].doi, '10.1038/nature14539');
  assert.equal(second[0].pages, '436–444');
});

test('generateKey: gaya penulis+tahun+kata, unik dengan sufiks', () => {
  const e = C.normalizeEntry({ title: 'Attention Is All You Need', authors: ['Ashish Vaswani'], year: 2017 });
  assert.equal(C.generateKey(e, []), 'vaswani2017attention');
  assert.equal(C.generateKey(e, [{ key: 'vaswani2017attention' }]), 'vaswani2017attentiona');
});

test('titleSimilarity & levenshtein', () => {
  assert.equal(C.levenshtein('kitten', 'sitting'), 3);
  assert.equal(C.titleSimilarity('Deep Learning', 'deep learning!'), 1);
  assert.ok(C.titleSimilarity('Deep Residual Learning for Image Recognition',
    'Deep Residual Learning for Image Recognitions') > 0.8);
  assert.ok(C.titleSimilarity('Attention Is All You Need', 'A Mathematical Theory of Communication') < 0.5);
});

test('findDuplicates: DOI sama dan judul mirip; mergeEntries mengisi field kosong', () => {
  const list = [
    C.normalizeEntry({ id: 'a', title: 'Deep Learning', authors: ['Yann LeCun'], year: 2015, doi: '10.1038/nature14539', tags: ['dl'] }),
    C.normalizeEntry({ id: 'b', title: 'Deep learning', authors: ['Yann LeCun'], year: 2015, venue: 'Nature', doi: 'https://doi.org/10.1038/NATURE14539', tags: ['tinjauan'] }),
    C.normalizeEntry({ id: 'c', title: 'Attention Is All You Need', authors: ['Ashish Vaswani'], year: 2017 }),
  ];
  const pairs = C.findDuplicates(list);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].reason, 'DOI sama');
  const merged = C.mergeEntries(list[0], list[1]);
  assert.equal(merged.venue, 'Nature');
  assert.deepEqual(merged.tags.sort(), ['dl', 'tinjauan']);
  assert.equal(merged.id, 'a');
});

test('completeness: skor per tipe dan daftar field kurang', () => {
  const full = C.normalizeEntry({ type: 'article', title: 'X', authors: ['A B'], year: 2020, venue: 'J', volume: '1', pages: '1–2', doi: '10.1000/xyz' });
  assert.equal(C.completeness(full).score, 100);
  const half = C.normalizeEntry({ type: 'book', title: 'X', authors: ['A B'] });
  const c = C.completeness(half);
  assert.equal(c.score, 50);
  assert.deepEqual(c.missing.sort(), ['publisher', 'year']);
});

test('validateEntry: judul/penulis wajib, DOI & URL diperiksa', () => {
  assert.ok(C.validateEntry({}).length >= 2);
  const bad = C.validateEntry({ title: 'X', authors: ['A B'], doi: 'bukan-doi', url: 'ftp://x' });
  assert.equal(bad.length, 2);
  assert.equal(C.validateEntry({ title: 'X', authors: ['A B'], year: 2024, doi: '10.1038/nature14539' }).length, 0);
});

test('formatCitation APA: penulis, tahun, venue, volume(nomor), halaman, DOI', () => {
  const e = C.parseBibTeX(SAMPLE_BIB).entries[0];
  const s = C.formatCitation(e, 'apa');
  assert.match(s, /^LeCun, Y\., Bengio, Y\., & Hinton, G\. \(2015\)\./);
  assert.match(s, /Nature, 521\(7553\), 436–444\./);
  assert.match(s, /https:\/\/doi\.org\/10\.1038\/nature14539$/);
});

test('formatCitation IEEE/Chicago/MLA dan sitasi dalam teks', () => {
  const e = C.parseBibTeX(SAMPLE_BIB).entries[0];
  assert.match(C.formatCitation(e, 'ieee', 3), /^\[3\] Y\. LeCun, Y\. Bengio, and G\. Hinton,/);
  assert.match(C.formatCitation(e, 'ieee', 3), /vol\. 521, no\. 7553, pp\. 436–444, 2015\./);
  assert.match(C.formatCitation(e, 'chicago'), /^LeCun, Yann, Yoshua Bengio, Geoffrey Hinton\. 2015\./);
  assert.match(C.formatCitation(e, 'mla'), /^LeCun, Yann, et al\. “Deep Learning\.” Nature, vol\. 521/);
  assert.equal(C.inTextCitation(e, 'apa'), '(LeCun et al., 2015)');
  assert.equal(C.inTextCitation(e, 'ieee', 7), '[7]');
  const two = C.normalizeEntry({ title: 'X', authors: ['Richard Sutton', 'Andrew Barto'], year: 2018 });
  assert.equal(C.inTextCitation(two, 'apa'), '(Sutton & Barto, 2018)');
});

test('bibliography: APA terurut abjad penulis, IEEE mempertahankan urutan + nomor', () => {
  const list = C.sampleData().slice(0, 4);
  const apa = C.bibliography(list, 'apa').split('\n\n');
  assert.match(apa[0], /^Devlin/);
  const ieee = C.bibliography(list, 'ieee').split('\n\n');
  assert.match(ieee[0], /^\[1\]/);
  assert.match(ieee[3], /^\[4\]/);
});

test('searchEntries: token AND, filter tipe/tag/tahun, urutan', () => {
  const list = C.sampleData();
  assert.equal(C.searchEntries(list, { query: 'deep learning' }).length, 4); // judul + tag ikut dicari
  assert.equal(C.searchEntries(list, { type: 'book' }).length, 2);
  assert.equal(C.searchEntries(list, { tag: 'cnn' }).length, 3);
  assert.ok(C.searchEntries(list, { yearFrom: 2016 }).every((e) => e.year >= 2016));
  const byYear = C.searchEntries(list, { sort: 'year-asc' });
  assert.equal(byYear[0].year, 1948);
  assert.equal(C.searchEntries(list, { query: 'tidakada' }).length, 0);
});

test('stats: total, per tipe/tahun, penulis teratas, cakupan DOI, median', () => {
  const s = C.stats(C.sampleData(), 2026);
  assert.equal(s.total, 10);
  assert.equal(s.oldest, 1948);
  assert.equal(s.newest, 2019);
  assert.ok(s.topAuthors[0].count >= 3); // Bengio / Hinton / LeCun
  assert.equal(s.byType.reduce((n, d) => n + d.count, 0), 10);
  assert.ok(s.doiCoverage > 0 && s.doiCoverage <= 100);
  assert.equal(s.recentShare, 0); // semua contoh <= 2019, dihitung dari 2026
});

test('coauthorGraph: simpul dan sisi berbobot', () => {
  const g = C.coauthorGraph(C.sampleData());
  const bengio = g.nodes.find((n) => n.name === 'Yoshua Bengio');
  assert.equal(bengio.works, 3);
  const edge = g.edges.find((e) => [e.a, e.b].includes('Yoshua Bengio') && [e.a, e.b].includes('Yann LeCun'));
  assert.equal(edge.weight, 2);
});

test('CSV round-trip dengan koma & tanda kutip di judul', () => {
  const list = [C.normalizeEntry({
    key: 'x2024', type: 'article', title: 'Judul, dengan "kutip" dan koma',
    authors: ['Fadhlan Ramadhan', 'Siti Rahmawati'], year: 2024,
    venue: 'Jurnal Uji', tags: ['a', 'b'], doi: '10.1000/uji',
  })];
  const back = C.parseCSV(C.toCSV(list)).entries;
  assert.equal(back.length, 1);
  assert.equal(back[0].title, 'Judul, dengan "kutip" dan koma');
  assert.deepEqual(back[0].authors, ['Fadhlan Ramadhan', 'Siti Rahmawati']);
  assert.deepEqual(back[0].tags, ['a', 'b']);
});

test('parseAny mendeteksi BibTeX / JSON / CSV; JSON rusak dilaporkan', () => {
  assert.equal(C.parseAny(SAMPLE_BIB).format, 'bibtex');
  assert.equal(C.parseAny(C.exportJSON(C.sampleData())).format, 'json');
  assert.equal(C.parseAny(C.toCSV(C.sampleData())).format, 'csv');
  const bad = C.parseAny('[{rusak');
  assert.equal(bad.entries.length, 0);
  assert.ok(bad.errors.length >= 1);
  assert.equal(C.parseAny('').entries.length, 0);
});

test('sampleData: 10 entri valid, tanpa duplikat, key unik', () => {
  const list = C.sampleData();
  assert.equal(list.length, 10);
  assert.equal(new Set(list.map((e) => e.key)).size, 10);
  list.forEach((e) => assert.equal(C.validateEntry(e).length, 0, e.key));
  assert.equal(C.findDuplicates(list).length, 0);
});
