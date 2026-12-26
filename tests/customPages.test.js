const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server');
const User = require('../src/models/User');
const CustomPage = require('../src/models/CustomPage');

describe('Custom pages: admin panel to app', () => {
  it.each(['about-us', 'help-support'])('serves the HTML an admin saves on the public %s endpoint', async (slug) => {
    const admin = await User.create({ name: 'Admin', mobile: '9999999999', role: 'admin', status: 'active' });
    const token = jwt.sign({ id: admin._id, role: admin.role }, process.env.JWT_SECRET);
    const auth = { Authorization: `Bearer ${token}` };

    // Listing the pages seeds the default ones
    const list = await request(app).get('/api/admin/super/pages').set(auth);
    expect(list.statusCode).toBe(200);
    const page = list.body.data.find((p) => p.slug === slug);
    expect(page).toBeDefined();

    const content = '<h2>New heading</h2><p>Updated from admin</p>';
    const update = await request(app).put(`/api/admin/super/pages/${page._id}`).set(auth).send({ content });
    expect(update.statusCode).toBe(200);

    const res = await request(app).get(`/api/pages/${slug}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.content).toBe(content);
  });

  it('adds help-support to a database that already has pages, without overwriting edits', async () => {
    const admin = await User.create({ name: 'Admin', mobile: '9999999999', role: 'admin', status: 'active' });
    const auth = { Authorization: `Bearer ${jwt.sign({ id: admin._id, role: admin.role }, process.env.JWT_SECRET)}` };
    await CustomPage.create({ title: 'About', slug: 'about-us', content: '<p>Existing</p>' });

    await request(app).get('/api/admin/super/pages').set(auth);
    expect((await request(app).get('/api/pages/help-support')).statusCode).toBe(200);

    await CustomPage.updateOne({ slug: 'help-support' }, { content: '<p>Edited</p>' });
    await request(app).get('/api/admin/super/pages').set(auth);
    const res = await request(app).get('/api/pages/help-support');
    expect(res.body.data.content).toBe('<p>Edited</p>');
    expect(await CustomPage.countDocuments()).toBe(2);
  });

  it('rejects page edits without an admin token', async () => {
    const res = await request(app).get('/api/admin/super/pages');
    expect(res.statusCode).toBe(401);
  });
});
