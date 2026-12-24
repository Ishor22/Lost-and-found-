/**
 * Sample listings shown until real ones exist. Every one is stored with is_demo = true, has no phone number and cannot be contacted.
 * Photos: demo/photos (credits in demo/PHOTO_CREDITS.md).
 */
export type DemoListing = {
  type: 'found' | 'lost'; title: string; category: string; description: string; photo: string;
  /** Name of a place or local level in the location dataset. */
  location: string;
  /** Days before the seeding date; left out when the listing has no date. */
  daysAgo?: number;
};

export const demoListings: DemoListing[] = [
  { type: 'found', title: 'Black Wallet', category: 'wallets', photo: 'black-wallet', location: 'New Baneshwor', daysAgo: 2, description: 'Black leather wallet found near a bus stop.' },
  { type: 'found', title: 'Samsung Phone', category: 'mobile_phones', photo: 'samsung-phone', location: 'Lakeside (Pokhara)', daysAgo: 3, description: 'Samsung phone found on a bench near the lake.' },
  { type: 'found', title: 'School Bag', category: 'bags', photo: 'school-bag', location: 'Narayangarh Chowk', daysAgo: 4, description: 'Black school bag with a front buckle, found at the bus park.' },
  { type: 'found', title: 'Car Keys', category: 'keys', photo: 'car-keys', location: 'Jawalakhel', daysAgo: 1, description: 'Car keys with a pink remote found near a parking area.' },
  { type: 'found', title: 'Wrist Watch', category: 'jewelry', photo: 'steel-watch', location: 'Bhaktapur Durbar Square', daysAgo: 6, description: 'Steel watch with a black dial, found near the ticket counter.' },
  { type: 'found', title: 'Green Bicycle', category: 'vehicles', photo: 'green-bicycle', location: 'Butwal Sub-Metropolitan City', daysAgo: 8, description: 'Green mountain bicycle left beside the road for several days.' },
  { type: 'found', title: 'White Earbuds', category: 'other', photo: 'earbuds', location: 'Biratnagar Metropolitan City', description: 'White wired earbuds found in a tea shop.' },
  { type: 'found', title: 'Important Documents', category: 'documents', photo: 'document-folder', location: 'Ratna Park', daysAgo: 5, description: 'Brown folder with papers inside, found on a park bench.' },
  { type: 'found', title: 'Black Suitcase', category: 'bags', photo: 'black-suitcase', location: 'Tribhuvan International Airport', daysAgo: 7, description: 'Large black suitcase found near the taxi stand.' },
  { type: 'found', title: 'Compact Camera', category: 'other', photo: 'compact-camera', location: 'Dharan Sub-Metropolitan City', daysAgo: 9, description: 'Small grey digital camera found at a viewpoint.' },

  { type: 'lost', title: 'Brown Wallet', category: 'wallets', photo: 'brown-wallet', location: 'Thamel', daysAgo: 1, description: 'Brown textured leather wallet, lost while shopping.' },
  { type: 'lost', title: 'Mobile Phone', category: 'mobile_phones', photo: 'mobile-phone', location: 'Kalanki', daysAgo: 2, description: 'Black phone with a blue lock screen, lost on a local bus.' },
  { type: 'lost', title: 'Laptop', category: 'other', photo: 'laptop', location: 'Pulchowk', daysAgo: 3, description: 'Silver laptop with a black keyboard, left in a café.' },
  { type: 'lost', title: 'House Keys', category: 'keys', photo: 'house-keys', location: 'Bhaktapur Municipality', description: 'Three keys on a blue clip with bottle-cap key rings.' },
  { type: 'lost', title: 'Digital Watch', category: 'jewelry', photo: 'digital-watch', location: 'Phewa Lake', daysAgo: 5, description: 'Black digital sports watch, lost while boating.' },
  { type: 'lost', title: 'White Bicycle', category: 'vehicles', photo: 'white-bicycle', location: 'Bharatpur Metropolitan City', daysAgo: 6, description: 'White bicycle with light blue tyres, missing from a parking spot.' },
  { type: 'lost', title: 'Headphones', category: 'other', photo: 'headphones', location: 'Birgunj Metropolitan City', daysAgo: 8, description: 'Black headphones, forgotten in the waiting room at the bus station.' },
  { type: 'lost', title: 'Shoulder Bag', category: 'bags', photo: 'shoulder-bag', location: 'Nepalgunj Airport', daysAgo: 4, description: 'Dark shoulder bag with brown leather handles.' },
  { type: 'lost', title: 'USB Drives', category: 'other', photo: 'usb-drives', location: 'Putalisadak', daysAgo: 7, description: 'Two blue USB drives, lost near a computer shop.' },
  { type: 'lost', title: 'Bead Bracelet', category: 'jewelry', photo: 'bead-bracelet', location: 'Boudhanath Stupa', daysAgo: 10, description: 'Brown stone bead bracelet with a silver clasp.' },
];
