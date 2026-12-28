/**
 * The only list of sample pictures, used by the website and the app through /api/v1/samples.
 * One item = one picture: public/samples/<key>.webp. To support another item, add a line here and its picture there.
 * The names are compared without capitals and plural "s".
 */
export type Sample = { key: string; name: string; also: string[] };
const s = (key: string, name: string, also = ''): Sample => ({ key, name, also: also ? also.split(', ') : [] });

export const samples: Sample[] = [
  s('wallet', 'Wallet', 'billfold, card holder, money bag'),
  s('purse', 'Purse', 'coin purse, pouch'),
  s('phone', 'Mobile Phone', 'mobile, phone, smartphone, smart phone, cell phone, cellphone, mobile set, iphone, samsung galaxy, galaxy, redmi, oneplus, oppo, vivo, realme'),
  s('tablet', 'Tablet', 'ipad, tab'),
  s('laptop', 'Laptop', 'notebook computer, macbook, macbook air, computer'),
  s('charger', 'Charger', 'adapter, charging cable'),
  s('power-bank', 'Power Bank', 'powerbank'),
  s('headphones', 'Headphones', 'head phone, headset'),
  s('earbuds', 'Earbuds', 'ear bud, earphone, ear phone, airpod, airpods pro, air pod'),
  s('usb-drive', 'USB Drive', 'pen drive, pendrive, flash drive, usb, usb stick'),
  s('camera', 'Camera', 'dslr'),
  s('calculator', 'Calculator'),
  s('keyboard', 'Keyboard'),
  s('mouse', 'Computer Mouse', 'mouse'),
  s('game-controller', 'Game Controller', 'gamepad, joystick, ps5 controller, ps4 controller'),
  s('school-bag', 'School Bag', 'bag, backpack, back pack, rucksack, college bag, laptop bag'),
  s('handbag', 'Handbag', 'hand bag, ladies bag, shoulder bag, side bag, sling bag, vanity bag'),
  s('shopping-bag', 'Shopping Bag', 'plastic bag, paper bag, tote bag, carry bag'),
  s('suitcase', 'Suitcase', 'luggage, trolley bag, travel bag, trolley'),
  s('briefcase', 'Briefcase', 'office bag'),
  s('keys', 'Keys', 'key ring, keyring, key chain, keychain, bunch of keys'),
  s('documents', 'Documents', 'document, certificate, paper, file, document folder, folder, land paper, lalpurja, marksheet, mark sheet'),
  s('id-card', 'ID Card', 'identity card, id, citizenship, citizenship card, citizenship certificate, nagarikta, license, licence, driving license, driving licence, license card, student card, voter card, pan card'),
  s('passport', 'Passport'),
  s('bank-card', 'Bank Card', 'atm card, atm, credit card, debit card, visa card'),
  s('money', 'Money', 'cash, rupee'),
  s('watch', 'Watch', 'wristwatch, smartwatch, wrist watch'),
  s('ring', 'Ring', 'finger ring'),
  s('necklace', 'Necklace', 'chain, gold chain, locket, mangalsutra, pendant'),
  s('bracelet', 'Bracelet', 'bangle, chura'),
  s('earrings', 'Earrings', 'ear ring, jhumka'),
  s('jewellery', 'Jewellery', 'jewelry, jewel, ornament, gold jewellery'),
  s('glasses', 'Glasses', 'eyeglasses, spectacles, specs, reading glasses, chasma'),
  s('sunglasses', 'Sunglasses', 'sun glasses, shades, goggles'),
  s('umbrella', 'Umbrella', 'chhata'),
  s('bottle', 'Water Bottle', 'bottle, thermos, flask'),
  s('helmet', 'Helmet'),
  s('bicycle', 'Bicycle', 'cycle, mountain bike, push bike'),
  s('motorcycle', 'Motorcycle', 'motorbike, motor bike, bike, motor cycle'),
  s('scooter', 'Scooter', 'scooty, moped'),
  s('car', 'Car', 'jeep, taxi'),
  s('pen', 'Pen', 'ball pen, ballpen, fountain pen'),
  s('pencil', 'Pencil'),
  s('book', 'Book', 'textbook, novel'),
  s('notebook', 'Notebook', 'note book, diary, copy, exercise book'),
  s('shoes', 'Shoes', 'shoe, sneaker, sports shoe, boot'),
  s('slippers', 'Slippers', 'slipper, flip flop, chappal'),
  s('jacket', 'Jacket', 'coat, blazer, down jacket'),
  s('cap', 'Cap', 'baseball cap'),
  s('gloves', 'Gloves', 'glove'),
  s('scarf', 'Scarf', 'muffler, shawl, pashmina'),
  s('t-shirt', 'T-Shirt', 'tshirt, shirt, jersey'),
  s('trousers', 'Trousers', 'pants, jeans'),
  s('dog', 'Dog', 'puppy, pet dog'),
  s('cat', 'Cat', 'kitten, pet cat'),
  s('parrot', 'Parrot'),
  s('cow', 'Cow'),
  s('goat', 'Goat'),
  s('football', 'Football', 'soccer ball'),
  s('guitar', 'Guitar'),
  s('toy', 'Toy', 'teddy bear, teddy, soft toy, stuffed toy'),
  s('stethoscope', 'Stethoscope'),
];

/** Names that end like a supported item but are something else: these get no sample. */
export const notSamples = ['sleeping bag', 'tea bag', 'punching bag', 'gas bottle', 'bottle cap', 'toy car', 'medicine tablet', 'hot dog', 'computer paper',
  'bike chain', 'cycle chain', 'phone book', 'cheque book', 'check book', 'bank book', 'pass book', 'magnifying glasses', 'dog chain', 'nail file', 'sim card id', 'drone camera'];
/** When the name itself says nothing, only a category the person chose that means one kind of item is used. */
export const categorySamples: Record<string, string> = { mobile_phones: 'phone', wallets: 'wallet', keys: 'keys', documents: 'documents', money: 'money' };
