// Creates a business with its owner login.
const Restaurant = require('../models/Restaurant');
const User = require('../models/User');

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';

async function createBusiness({ name, mode, email, passwordHash }) {
  const base = slugify(name);
  const slug = (await Restaurant.exists({ slug: base })) ? `${base}-${Date.now().toString(36)}` : base;
  const restaurant = await Restaurant.create({ name, slug, mode });
  try {
    const user = await User.create({ email, role: 'owner', restaurantId: restaurant._id, passwordHash });
    return { restaurant, user };
  } catch (e) {
    await Restaurant.deleteOne({ _id: restaurant._id });
    throw e;
  }
}

module.exports = { createBusiness };
