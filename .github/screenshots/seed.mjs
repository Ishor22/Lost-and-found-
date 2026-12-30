// Made-up people and items for the screenshots. Runs only against the local backend of the screenshot workflow.
const B = 'http://localhost:8080/api/v1';
const call = async (path, { token, json, form } = {}) => {
  const r = await fetch(B + path, { method: json || form ? 'POST' : 'GET', headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(json && { 'Content-Type': 'application/json' }) }, body: form ?? (json && JSON.stringify(json)) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
};
const person = async (displayName, email) => (await call('/auth/register', { json: { displayName, email, password: 'screenshot-pass' } })).accessToken;
const sita = await person('Sita', 'sita@example.com'), ramesh = await person('Ramesh', 'ramesh@example.com');
const districts = (await call('/locations?kind=district&limit=100')).items;
const post = async (token, type, title, district, place, description, extra = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ type, title, districtId: districts.find((d) => d.name === district).id, customPlace: place, description, useSample: 'true', ...extra })) f.set(k, String(v));
  return (await call('/listings', { token, form: f })).listing;
};
await post(sita, 'lost', 'Bicycle', 'Chitwan', 'Bharatpur, bus park', 'Red bicycle with a black basket.');
await post(ramesh, 'lost', 'School bag', 'Lalitpur', 'Jawalakhel', 'Blue school bag with books inside.');
await post(sita, 'lost', 'Wrist watch', 'Kaski', 'Lakeside, near the boats', 'Silver watch with a brown strap.');
await post(ramesh, 'lost', 'Laptop', 'Kathmandu', 'New Baneshwor, bus stop', 'Grey laptop in a black sleeve.');
await post(sita, 'found', 'Umbrella', 'Bhaktapur', 'Durbar Square gate', 'Black folding umbrella left on a bench.');
await post(ramesh, 'found', 'Mobile phone', 'Kaski', 'Lakeside, near the park', 'Found switched off. Tell me the lock screen picture.');
await post(ramesh, 'found', 'Bunch of keys', 'Lalitpur', 'Pulchowk, near the campus', 'Three keys on a red key ring.');
await post(sita, 'found', 'Backpack', 'Kathmandu', 'Thamel, near the bakery', 'Green backpack with a water bottle.');
const wallet = await post(sita, 'found', 'Black wallet', 'Kathmandu', 'New Road, near the clock tower', 'Leather wallet. Tell me what is inside to claim it.', { contactPreference: 'both', showPhone: 'true', phone: '9800000000' });
const chat = (await call(`/listings/${wallet.id}/conversations`, { token: ramesh, json: { body: 'Hello, I think this is my wallet. I lost it on New Road yesterday.' } })).conversationId;
await call(`/conversations/${chat}/messages`, { token: sita, json: { body: 'Hi! Can you tell me what colour the card inside is?' } });
await call(`/conversations/${chat}/messages`, { token: ramesh, json: { body: 'It is a blue library card with my name on it.' } });
await call(`/conversations/${chat}/messages`, { token: sita, json: { body: 'That matches. We can meet at the police post near the tower.' } });
console.log('seeded');
