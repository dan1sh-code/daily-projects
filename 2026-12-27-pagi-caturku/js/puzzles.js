// Puzzle mate paksa. Setiap posisi diverifikasi solver eksak di unit test:
// penyerang memang bisa memaksa mate dalam `mateIn` langkah, dan tidak lebih cepat.
export const PUZZLES = [
  {
    id: 'baris-belakang',
    title: 'Mate Baris Belakang',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    mateIn: 1,
    hint: 'Raja hitam terkurung pionnya sendiri. Bentengmu tinggal masuk.',
  },
  {
    id: 'menteri-pendamping',
    title: 'Menteri Didampingi Raja',
    fen: '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    mateIn: 1,
    hint: 'Menteri yang dilindungi raja bisa mendekat tanpa takut ditangkap.',
  },
  {
    id: 'skolar',
    title: 'Jebakan Skolar',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    mateIn: 1,
    hint: 'Petak f7 hanya dijaga raja. Siapa yang menyerangnya dua kali?',
  },
  {
    id: 'dua-benteng',
    title: 'Dua Benteng Berurutan',
    fen: '5rk1/5ppp/8/2B3N1/3B4/8/4RPPP/4R1K1 w - - 0 1',
    mateIn: 2,
    hint: 'Dua benteng bertumpuk di file e menyerang penjaga baris belakang; para gajah dan kuda menutup semua jalan kabur raja.',
  },
  {
    id: 'kuda-tercekik',
    title: 'Kuda Mencekik Raja',
    fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
    mateIn: 1,
    hint: 'Raja hitam dikurung benteng dan pionnya sendiri. Kuda menyerang dari sudut yang tak terjangkau.',
  },
  {
    id: 'menteri-gajah',
    title: 'Menteri dan Gajah',
    fen: '6k1/1p3ppp/7B/4N3/8/1Q6/5PPP/6K1 w - - 0 1',
    mateIn: 2,
    hint: 'Ambil pion penjaga dengan skak, paksa raja ke pojok, lalu mate di g7 yang dijaga gajah.',
  },
];
