// Data 118 unsur: [nomor atom, simbol, nama Indonesia, massa atom relatif,
// kategori, golongan (1-18, 0 untuk blok-f), periode]
// Massa unsur sintetis memakai nomor massa isotop terberat yang dikenal.
const RAW = [
[1,'H','Hidrogen',1.008,'nonlogam',1,1],[2,'He','Helium',4.003,'gas-mulia',18,1],
[3,'Li','Litium',6.94,'alkali',1,2],[4,'Be','Berilium',9.012,'alkali-tanah',2,2],
[5,'B','Boron',10.81,'metaloid',13,2],[6,'C','Karbon',12.011,'nonlogam',14,2],
[7,'N','Nitrogen',14.007,'nonlogam',15,2],[8,'O','Oksigen',15.999,'nonlogam',16,2],
[9,'F','Fluorin',18.998,'halogen',17,2],[10,'Ne','Neon',20.18,'gas-mulia',18,2],
[11,'Na','Natrium',22.99,'alkali',1,3],[12,'Mg','Magnesium',24.305,'alkali-tanah',2,3],
[13,'Al','Aluminium',26.982,'pasca-transisi',13,3],[14,'Si','Silikon',28.085,'metaloid',14,3],
[15,'P','Fosfor',30.974,'nonlogam',15,3],[16,'S','Belerang',32.06,'nonlogam',16,3],
[17,'Cl','Klorin',35.45,'halogen',17,3],[18,'Ar','Argon',39.948,'gas-mulia',18,3],
[19,'K','Kalium',39.098,'alkali',1,4],[20,'Ca','Kalsium',40.078,'alkali-tanah',2,4],
[21,'Sc','Skandium',44.956,'transisi',3,4],[22,'Ti','Titanium',47.867,'transisi',4,4],
[23,'V','Vanadium',50.942,'transisi',5,4],[24,'Cr','Kromium',51.996,'transisi',6,4],
[25,'Mn','Mangan',54.938,'transisi',7,4],[26,'Fe','Besi',55.845,'transisi',8,4],
[27,'Co','Kobalt',58.933,'transisi',9,4],[28,'Ni','Nikel',58.693,'transisi',10,4],
[29,'Cu','Tembaga',63.546,'transisi',11,4],[30,'Zn','Seng',65.38,'transisi',12,4],
[31,'Ga','Galium',69.723,'pasca-transisi',13,4],[32,'Ge','Germanium',72.63,'metaloid',14,4],
[33,'As','Arsenik',74.922,'metaloid',15,4],[34,'Se','Selenium',78.971,'nonlogam',16,4],
[35,'Br','Bromin',79.904,'halogen',17,4],[36,'Kr','Kripton',83.798,'gas-mulia',18,4],
[37,'Rb','Rubidium',85.468,'alkali',1,5],[38,'Sr','Stronsium',87.62,'alkali-tanah',2,5],
[39,'Y','Itrium',88.906,'transisi',3,5],[40,'Zr','Zirkonium',91.224,'transisi',4,5],
[41,'Nb','Niobium',92.906,'transisi',5,5],[42,'Mo','Molibdenum',95.95,'transisi',6,5],
[43,'Tc','Teknesium',98,'transisi',7,5],[44,'Ru','Rutenium',101.07,'transisi',8,5],
[45,'Rh','Rodium',102.91,'transisi',9,5],[46,'Pd','Paladium',106.42,'transisi',10,5],
[47,'Ag','Perak',107.87,'transisi',11,5],[48,'Cd','Kadmium',112.41,'transisi',12,5],
[49,'In','Indium',114.82,'pasca-transisi',13,5],[50,'Sn','Timah',118.71,'pasca-transisi',14,5],
[51,'Sb','Antimon',121.76,'metaloid',15,5],[52,'Te','Telurium',127.6,'metaloid',16,5],
[53,'I','Iodin',126.9,'halogen',17,5],[54,'Xe','Xenon',131.29,'gas-mulia',18,5],
[55,'Cs','Sesium',132.91,'alkali',1,6],[56,'Ba','Barium',137.33,'alkali-tanah',2,6],
[57,'La','Lantanum',138.91,'lantanida',0,6],[58,'Ce','Serium',140.12,'lantanida',0,6],
[59,'Pr','Praseodimium',140.91,'lantanida',0,6],[60,'Nd','Neodimium',144.24,'lantanida',0,6],
[61,'Pm','Prometium',145,'lantanida',0,6],[62,'Sm','Samarium',150.36,'lantanida',0,6],
[63,'Eu','Europium',151.96,'lantanida',0,6],[64,'Gd','Gadolinium',157.25,'lantanida',0,6],
[65,'Tb','Terbium',158.93,'lantanida',0,6],[66,'Dy','Disprosium',162.5,'lantanida',0,6],
[67,'Ho','Holmium',164.93,'lantanida',0,6],[68,'Er','Erbium',167.26,'lantanida',0,6],
[69,'Tm','Tulium',168.93,'lantanida',0,6],[70,'Yb','Iterbium',173.05,'lantanida',0,6],
[71,'Lu','Lutesium',174.97,'lantanida',0,6],[72,'Hf','Hafnium',178.49,'transisi',4,6],
[73,'Ta','Tantalum',180.95,'transisi',5,6],[74,'W','Wolfram',183.84,'transisi',6,6],
[75,'Re','Renium',186.21,'transisi',7,6],[76,'Os','Osmium',190.23,'transisi',8,6],
[77,'Ir','Iridium',192.22,'transisi',9,6],[78,'Pt','Platina',195.08,'transisi',10,6],
[79,'Au','Emas',196.97,'transisi',11,6],[80,'Hg','Raksa',200.59,'transisi',12,6],
[81,'Tl','Talium',204.38,'pasca-transisi',13,6],[82,'Pb','Timbal',207.2,'pasca-transisi',14,6],
[83,'Bi','Bismut',208.98,'pasca-transisi',15,6],[84,'Po','Polonium',209,'pasca-transisi',16,6],
[85,'At','Astatin',210,'halogen',17,6],[86,'Rn','Radon',222,'gas-mulia',18,6],
[87,'Fr','Fransium',223,'alkali',1,7],[88,'Ra','Radium',226,'alkali-tanah',2,7],
[89,'Ac','Aktinium',227,'aktinida',0,7],[90,'Th','Torium',232.04,'aktinida',0,7],
[91,'Pa','Protaktinium',231.04,'aktinida',0,7],[92,'U','Uranium',238.03,'aktinida',0,7],
[93,'Np','Neptunium',237,'aktinida',0,7],[94,'Pu','Plutonium',244,'aktinida',0,7],
[95,'Am','Amerisium',243,'aktinida',0,7],[96,'Cm','Kurium',247,'aktinida',0,7],
[97,'Bk','Berkelium',247,'aktinida',0,7],[98,'Cf','Kalifornium',251,'aktinida',0,7],
[99,'Es','Einsteinium',252,'aktinida',0,7],[100,'Fm','Fermium',257,'aktinida',0,7],
[101,'Md','Mendelevium',258,'aktinida',0,7],[102,'No','Nobelium',259,'aktinida',0,7],
[103,'Lr','Lawrensium',266,'aktinida',0,7],[104,'Rf','Rutherfordium',267,'transisi',4,7],
[105,'Db','Dubnium',268,'transisi',5,7],[106,'Sg','Seaborgium',269,'transisi',6,7],
[107,'Bh','Bohrium',270,'transisi',7,7],[108,'Hs','Hassium',277,'transisi',8,7],
[109,'Mt','Meitnerium',278,'transisi',9,7],[110,'Ds','Darmstadtium',281,'transisi',10,7],
[111,'Rg','Roentgenium',282,'transisi',11,7],[112,'Cn','Kopernisium',285,'transisi',12,7],
[113,'Nh','Nihonium',286,'pasca-transisi',13,7],[114,'Fl','Flerovium',289,'pasca-transisi',14,7],
[115,'Mc','Moskovium',290,'pasca-transisi',15,7],[116,'Lv','Livermorium',293,'pasca-transisi',16,7],
[117,'Ts','Tennesin',294,'halogen',17,7],[118,'Og','Oganeson',294,'gas-mulia',18,7],
];

export const CATEGORIES = {
  'alkali': 'Logam alkali', 'alkali-tanah': 'Alkali tanah', 'transisi': 'Logam transisi',
  'pasca-transisi': 'Pasca-transisi', 'metaloid': 'Metaloid', 'nonlogam': 'Nonlogam',
  'halogen': 'Halogen', 'gas-mulia': 'Gas mulia', 'lantanida': 'Lantanida', 'aktinida': 'Aktinida',
};

export const ELEMENTS = RAW.map(([number, symbol, name, mass, category, group, period]) => {
  // Posisi tampil: blok-f ditaruh di dua baris terpisah di bawah tabel utama.
  let x = group, y = period;
  if (category === 'lantanida') { x = 3 + (number - 57); y = 9; }
  if (category === 'aktinida') { x = 3 + (number - 89); y = 10; }
  return { number, symbol, name, mass, category, group, period, x, y };
});

export const BY_SYMBOL = new Map(ELEMENTS.map(e => [e.symbol, e]));
