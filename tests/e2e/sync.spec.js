// Cloud sync and shared lists, against the real schema and Row Level Security. Needs the test cloud.
import { test, expect, seed, stored, closeSheet, freshPage, CATS } from '../support/fixtures.js';
import { useCloud, createUser, sql, POSTGREST } from '../support/cloud.js';

test.skip(!POSTGREST, 'needs PostgREST: set POSTGREST_URL (see README, Testing)');
test.use({ geolocation: { latitude: 37.99, longitude: -1.13 }, permissions: ['geolocation'] });

/** A page signed in as `user`, with `data` on the device. */
async function device(browser, user, data) {
  const page = await freshPage(browser);
  await useCloud(page.context(), { as: user });
  await seed(page, data);
  await page.goto('/');
  return page;
}

test('downloads every place on a new device, even more than a page of 1000', async ({ browser }) => {
  const ana = createUser('Ana');
  sql(`insert into places (user_id, id, name, cat, created, updated)
       select '${ana.id}', 'p' || lpad(g::text, 5, '0'), 'Sitio ' || g, 'otro', 1000, 1000 + g from generate_series(1, 1205) g`);
  const page = await device(browser, ana, null);
  await expect.poll(async () => (await stored(page)).places.length, { timeout: 15000 }).toBe(1205);
  await page.context().close();
});

test('an edit made while a place is being uploaded is uploaded too', async ({ browser }) => {
  const ana = createUser('Ana');
  sql(
    `insert into places (user_id, id, name, cat, status, created, updated) values ('${ana.id}', 'a1', 'Casa Pepe', 'rest', 'been', 1, 1)`,
  );
  const page = await device(browser, ana, null);
  await expect.poll(async () => (await stored(page)).places.length).toBe(1);

  // Hold the next upload of a place for a moment, and edit the place again meanwhile.
  let held = 0;
  await page.route('**/rest/v1/places**', async (route) => {
    if (route.request().method() === 'POST' && !held++) await new Promise((ok) => setTimeout(ok, 1500));
    await route.fallback();
  });
  await page.click('.seg [data-view=list]');
  await page.click('[data-id=a1]');
  await page.click('#sheet .rate [data-r="3"]');
  await expect.poll(() => held).toBe(1); // the upload with 3 stars is on its way
  await page.click('#sheet .rate [data-r="5"]');
  await expect
    .poll(() => sql(`select rating from places where user_id = '${ana.id}'`), { timeout: 15000 })
    .toBe('5');
  await page.context().close();
});

test('a deletion on one device reaches the other', async ({ browser }) => {
  const ana = createUser('Ana');
  const data = {
    cats: CATS,
    places: [{ id: 'a1', name: 'Casa Pepe', cat: 'rest', status: 'been', created: 1, updated: 1 }],
  };
  const laptop = await device(browser, ana, data);
  await expect
    .poll(() => sql(`select count(*) from places where user_id = '${ana.id}' and not deleted`))
    .toBe('1');
  const phone = await device(browser, ana, null);
  await expect.poll(async () => (await stored(phone)).places.map((p) => p.name)).toEqual(['Casa Pepe']);

  await laptop.click('.seg [data-view=list]');
  await laptop.click('[data-id=a1]');
  await laptop.click('[data-act=del]');
  await laptop.click('[data-act=del]');
  await expect.poll(() => sql(`select deleted from places where user_id = '${ana.id}'`)).toBe('t');
  await phone.reload();
  await expect.poll(async () => (await stored(phone)).places).toEqual([]);
  await laptop.context().close();
  await phone.context().close();
});

test('a shared list: invite, join, add places, and remove a member', async ({ browser }) => {
  const ana = createUser('Ana');
  const bea = createUser('Bea');
  const A = await device(browser, ana, {
    cats: CATS,
    places: [
      {
        id: 'a1',
        name: 'Bar Pepe',
        cat: 'rest',
        status: 'been',
        rating: 5,
        notes: 'Nota privada de Ana',
        dishes: 'Croquetas',
        tags: ['terraza'],
        price: 2,
        lat: 37.985,
        lng: -1.13,
        city: 'Murcia',
        created: 1,
      },
    ],
  });
  await A.click('#plansBtn');
  await A.click('[data-tab=shared]');
  await A.fill('#sl-new', 'Cenas con amigas');
  await A.click('#sl-add');
  await expect(A.locator('#sheet .sub')).toContainText('Ana');
  await A.click('#sl-addp');
  await A.check('[data-pid=a1]');
  await A.click('#sa-go');
  await expect(A.locator('#sl-list .card b')).toHaveText(['Bar Pepe']);
  const { id: listId, code } = (await stored(A, 'mis-sitios-shared-v1')).lists[0];

  const B = await device(browser, bea, {
    cats: CATS,
    places: [{ id: 'b1', name: 'Café Bea', cat: 'otro', status: 'want', lat: 37.98, lng: -1.14, created: 1 }],
  });
  await B.goto(`/#j=${code}`);
  await B.click('#jn-yes');
  await expect(B.locator('#sheet .sub')).toContainText('Bea');
  await expect(B.locator('#sl-list .card b')).toHaveText(['Bar Pepe']);
  await B.click('#sl-list [data-sp]');
  await expect(B.locator('#sheet')).not.toContainText('Nota privada de Ana'); // notes stay private
  await expect(B.locator('#ss-del')).toHaveCount(0); // and it is not hers to remove
  await B.click('#ss-save');
  await expect.poll(async () => (await stored(B)).places.find((p) => p.name === 'Bar Pepe')?.who).toBe('Ana');

  await closeSheet(B);
  await B.click('.seg [data-view=list]');
  await B.click('[data-id=b1]');
  await B.click('#d-slist');
  await B.check('#sheet [data-l]');
  await B.click('#spk-go');
  await expect
    .poll(() => sql(`select count(*) from shared_places where list_id = '${listId}' and name = 'Café Bea'`))
    .toBe('1');

  await A.reload();
  await A.click('#plansBtn');
  await A.click('[data-sl]');
  await expect(A.locator('#sl-list .card em')).toHaveText(['Lo añadió Bea', 'Lo añadió Ana']);
  await A.click('#sheet details summary');
  const kick = A.locator('[data-kick]');
  await kick.click();
  await kick.click();
  await expect(A.locator('#sheet .sub')).not.toContainText('Bea');

  await B.reload();
  await B.click('#plansBtn');
  await expect(B.locator('[data-sl]')).toHaveCount(0);
  await A.context().close();
  await B.context().close();
});
