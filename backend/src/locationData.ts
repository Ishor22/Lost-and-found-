/**
 * Starter Nepal location dataset.
 * Coordinates are approximate centroids (WGS84) suitable for straight-line
 * "approximate distance" only. Provinces intentionally have no coordinates.
 * Extend this file (or insert rows into `locations`) to add more municipalities/places.
 */
export type LatLng = [number, number];

export const provinces: Record<string, Record<string, LatLng>> = {
  'Koshi Province': {
    Taplejung: [27.35, 87.67], Panchthar: [27.13, 87.8], Ilam: [26.91, 87.93], Jhapa: [26.64, 87.89],
    Morang: [26.65, 87.46], Sunsari: [26.63, 87.18], Dhankuta: [26.98, 87.34], Terhathum: [27.12, 87.55],
    Sankhuwasabha: [27.37, 87.23], Bhojpur: [27.17, 87.05], Solukhumbu: [27.79, 86.71],
    Okhaldhunga: [27.31, 86.5], Khotang: [27.02, 86.85], Udayapur: [26.93, 86.52],
  },
  'Madhesh Province': {
    Saptari: [26.63, 86.74], Siraha: [26.65, 86.2], Dhanusha: [26.83, 85.96], Mahottari: [26.85, 85.8],
    Sarlahi: [27.0, 85.57], Rautahat: [27.0, 85.3], Bara: [27.08, 85.0], Parsa: [27.13, 84.8],
  },
  'Bagmati Province': {
    Sindhuli: [27.25, 85.97], Ramechhap: [27.33, 86.08], Dolakha: [27.67, 86.17], Sindhupalchok: [27.95, 85.69],
    Kavrepalanchok: [27.55, 85.55], Lalitpur: [27.58, 85.32], Bhaktapur: [27.67, 85.43], Kathmandu: [27.7, 85.32],
    Nuwakot: [27.91, 85.17], Rasuwa: [28.11, 85.3], Dhading: [27.87, 84.92], Makwanpur: [27.43, 85.03],
    Chitwan: [27.53, 84.45],
  },
  'Gandaki Province': {
    Gorkha: [28.0, 84.63], Lamjung: [28.28, 84.38], Tanahun: [27.93, 84.25], Syangja: [28.0, 83.87],
    Kaski: [28.26, 83.97], Manang: [28.66, 84.02], Mustang: [28.99, 83.85], Parbat: [28.35, 83.68],
    Baglung: [28.27, 83.59], Myagdi: [28.5, 83.4], Nawalpur: [27.65, 84.1],
  },
  'Lumbini Province': {
    Parasi: [27.5, 83.65], Rupandehi: [27.5, 83.45], Kapilvastu: [27.55, 83.05], Palpa: [27.87, 83.55],
    Arghakhanchi: [27.95, 83.1], Gulmi: [28.08, 83.28], Pyuthan: [28.1, 82.85], Rolpa: [28.35, 82.65],
    'Rukum East': [28.6, 82.6], Dang: [28.0, 82.3], Banke: [28.1, 81.75], Bardiya: [28.35, 81.35],
  },
  'Karnali Province': {
    'Rukum West': [28.6, 82.3], Salyan: [28.38, 82.17], Dolpa: [29.0, 82.85], Humla: [29.97, 81.83],
    Jumla: [29.27, 82.18], Kalikot: [29.13, 81.62], Mugu: [29.5, 82.1], Surkhet: [28.6, 81.62],
    Dailekh: [28.85, 81.7], Jajarkot: [28.7, 82.2],
  },
  'Sudurpashchim Province': {
    Kailali: [28.75, 80.95], Achham: [29.05, 81.25], Doti: [29.25, 80.95], Bajhang: [29.55, 81.2],
    Bajura: [29.4, 81.5], Kanchanpur: [28.85, 80.35], Dadeldhura: [29.3, 80.58], Baitadi: [29.5, 80.42],
    Darchula: [29.85, 80.55],
  },
};

/** [municipality name, district, lat, lng] */
export const municipalities: Array<[string, string, number, number]> = [
  ['Kathmandu Metropolitan City', 'Kathmandu', 27.7172, 85.324],
  ['Kirtipur Municipality', 'Kathmandu', 27.6667, 85.2778],
  ['Budhanilkantha Municipality', 'Kathmandu', 27.7783, 85.3639],
  ['Tokha Municipality', 'Kathmandu', 27.76, 85.33],
  ['Gokarneshwor Municipality', 'Kathmandu', 27.735, 85.385],
  ['Tarakeshwar Municipality', 'Kathmandu', 27.755, 85.265],
  ['Chandragiri Municipality', 'Kathmandu', 27.67, 85.2],
  ['Nagarjun Municipality', 'Kathmandu', 27.73, 85.26],
  ['Dakshinkali Municipality', 'Kathmandu', 27.6, 85.27],
  ['Kageshwori Manohara Municipality', 'Kathmandu', 27.74, 85.4],
  ['Lalitpur Metropolitan City', 'Lalitpur', 27.6588, 85.3247],
  ['Godawari Municipality', 'Lalitpur', 27.58, 85.38],
  ['Mahalaxmi Municipality', 'Lalitpur', 27.64, 85.35],
  ['Bhaktapur Municipality', 'Bhaktapur', 27.671, 85.4298],
  ['Madhyapur Thimi Municipality', 'Bhaktapur', 27.68, 85.38],
  ['Suryabinayak Municipality', 'Bhaktapur', 27.65, 85.43],
  ['Changunarayan Municipality', 'Bhaktapur', 27.71, 85.43],
  ['Dhulikhel Municipality', 'Kavrepalanchok', 27.619, 85.539],
  ['Banepa Municipality', 'Kavrepalanchok', 27.632, 85.521],
  ['Panauti Municipality', 'Kavrepalanchok', 27.585, 85.516],
  ['Bidur Municipality', 'Nuwakot', 27.9, 85.17],
  ['Hetauda Sub-Metropolitan City', 'Makwanpur', 27.4283, 85.0322],
  ['Bharatpur Metropolitan City', 'Chitwan', 27.6833, 84.4333],
  ['Pokhara Metropolitan City', 'Kaski', 28.2096, 83.9856],
  ['Damauli (Byas) Municipality', 'Tanahun', 27.977, 84.277],
  ['Besisahar Municipality', 'Lamjung', 28.23, 84.38],
  ['Gorkha Municipality', 'Gorkha', 28.0, 84.63],
  ['Waling Municipality', 'Syangja', 27.983, 83.767],
  ['Baglung Municipality', 'Baglung', 28.27, 83.59],
  ['Butwal Sub-Metropolitan City', 'Rupandehi', 27.7, 83.4483],
  ['Siddharthanagar Municipality', 'Rupandehi', 27.5, 83.45],
  ['Tansen Municipality', 'Palpa', 27.868, 83.547],
  ['Kapilvastu Municipality', 'Kapilvastu', 27.544, 83.056],
  ['Ghorahi Sub-Metropolitan City', 'Dang', 28.04, 82.4833],
  ['Tulsipur Sub-Metropolitan City', 'Dang', 28.13, 82.297],
  ['Nepalgunj Sub-Metropolitan City', 'Banke', 28.05, 81.6167],
  ['Gulariya Municipality', 'Bardiya', 28.2, 81.333],
  ['Birendranagar Municipality', 'Surkhet', 28.6, 81.6333],
  ['Chandannath Municipality (Jumla)', 'Jumla', 29.274, 82.183],
  ['Dhangadhi Sub-Metropolitan City', 'Kailali', 28.7, 80.5833],
  ['Bhimdatta Municipality (Mahendranagar)', 'Kanchanpur', 28.9833, 80.15],
  ['Dipayal Silgadhi Municipality', 'Doti', 29.257, 80.938],
  ['Amargadhi Municipality', 'Dadeldhura', 29.3, 80.583],
  ['Biratnagar Metropolitan City', 'Morang', 26.4525, 87.2718],
  ['Dharan Sub-Metropolitan City', 'Sunsari', 26.812, 87.284],
  ['Itahari Sub-Metropolitan City', 'Sunsari', 26.665, 87.274],
  ['Inaruwa Municipality', 'Sunsari', 26.6, 87.15],
  ['Damak Municipality', 'Jhapa', 26.66, 87.7],
  ['Bhadrapur Municipality', 'Jhapa', 26.544, 88.095],
  ['Mechinagar Municipality', 'Jhapa', 26.65, 88.15],
  ['Ilam Municipality', 'Ilam', 26.91, 87.926],
  ['Dhankuta Municipality', 'Dhankuta', 26.983, 87.344],
  ['Rajbiraj Municipality', 'Saptari', 26.54, 86.75],
  ['Lahan Municipality', 'Siraha', 26.72, 86.49],
  ['Janakpur Sub-Metropolitan City', 'Dhanusha', 26.7288, 85.9266],
  ['Malangwa Municipality', 'Sarlahi', 26.86, 85.56],
  ['Gaur Municipality', 'Rautahat', 26.766, 85.278],
  ['Kalaiya Sub-Metropolitan City', 'Bara', 27.027, 85.004],
  ['Birgunj Metropolitan City', 'Parsa', 27.0104, 84.8772],
];

/** [place name, municipality (full name above), lat, lng] */
export const places: Array<[string, string, number, number]> = [
  // Kathmandu
  ['Tribhuvan International Airport', 'Kathmandu Metropolitan City', 27.6966, 85.3591],
  ['Thamel', 'Kathmandu Metropolitan City', 27.7154, 85.3123],
  ['Ratna Park', 'Kathmandu Metropolitan City', 27.706, 85.315],
  ['New Bus Park (Gongabu)', 'Kathmandu Metropolitan City', 27.736, 85.313],
  ['Kalanki', 'Kathmandu Metropolitan City', 27.6935, 85.2813],
  ['Koteshwor', 'Kathmandu Metropolitan City', 27.678, 85.349],
  ['New Baneshwor', 'Kathmandu Metropolitan City', 27.691, 85.342],
  ['Maitighar', 'Kathmandu Metropolitan City', 27.694, 85.322],
  ['Putalisadak', 'Kathmandu Metropolitan City', 27.705, 85.323],
  ['Kalimati', 'Kathmandu Metropolitan City', 27.698, 85.299],
  ['Balaju', 'Kathmandu Metropolitan City', 27.735, 85.303],
  ['Swayambhunath', 'Kathmandu Metropolitan City', 27.7149, 85.2904],
  ['Pashupatinath Temple', 'Kathmandu Metropolitan City', 27.7105, 85.3487],
  ['Boudhanath Stupa', 'Kathmandu Metropolitan City', 27.7215, 85.362],
  ['Basantapur Durbar Square', 'Kathmandu Metropolitan City', 27.7045, 85.307],
  ['Maharajgunj', 'Kathmandu Metropolitan City', 27.739, 85.333],
  ['Chabahil', 'Kathmandu Metropolitan City', 27.718, 85.346],
  ['Kamaladi', 'Kathmandu Metropolitan City', 27.711, 85.318],
  ['Lazimpat', 'Kathmandu Metropolitan City', 27.727, 85.319],
  ['Sundhara', 'Kathmandu Metropolitan City', 27.701, 85.314],
  ['Teku', 'Kathmandu Metropolitan City', 27.695, 85.304],
  // Lalitpur
  ['Patan Durbar Square', 'Lalitpur Metropolitan City', 27.6727, 85.325],
  ['Jawalakhel', 'Lalitpur Metropolitan City', 27.673, 85.316],
  ['Pulchowk', 'Lalitpur Metropolitan City', 27.677, 85.318],
  ['Kupondole', 'Lalitpur Metropolitan City', 27.686, 85.318],
  ['Satdobato', 'Lalitpur Metropolitan City', 27.656, 85.325],
  ['Lagankhel', 'Lalitpur Metropolitan City', 27.667, 85.322],
  ['Imadol', 'Lalitpur Metropolitan City', 27.655, 85.347],
  ['Gwarko', 'Lalitpur Metropolitan City', 27.667, 85.333],
  ['Godawari Botanical Garden', 'Godawari Municipality', 27.597, 85.379],
  // Bhaktapur
  ['Bhaktapur Durbar Square', 'Bhaktapur Municipality', 27.6722, 85.4281],
  // Pokhara
  ['Lakeside (Pokhara)', 'Pokhara Metropolitan City', 28.2096, 83.959],
  ['Pokhara Airport', 'Pokhara Metropolitan City', 28.2009, 83.9821],
  ['Prithvi Chowk (Pokhara)', 'Pokhara Metropolitan City', 28.213, 83.988],
  ['Phewa Lake', 'Pokhara Metropolitan City', 28.207, 83.945],
  ['World Peace Pagoda', 'Pokhara Metropolitan City', 28.193, 83.945],
  // Others
  ['Sauraha (Chitwan National Park)', 'Bharatpur Metropolitan City', 27.578, 84.5],
  ['Narayangarh Chowk', 'Bharatpur Metropolitan City', 27.7, 84.43],
  ['Gautam Buddha Airport', 'Siddharthanagar Municipality', 27.505, 83.417],
  ['Biratnagar Airport', 'Biratnagar Metropolitan City', 26.4815, 87.264],
  ['Janaki Mandir', 'Janakpur Sub-Metropolitan City', 26.73, 85.924],
  ['Nepalgunj Airport', 'Nepalgunj Sub-Metropolitan City', 28.104, 81.667],
];
// Lumbini Sacred Garden lies in Rupandehi district, outside any municipality in this starter list.
export const districtPlaces: Array<[string, string, number, number]> = [
  ['Lumbini Sacred Garden', 'Rupandehi', 27.469, 83.276],
];
