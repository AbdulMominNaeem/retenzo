// A ready-made café and restaurant menu. Prices are placeholders in rupees for the owner to change.
const crypto = require('crypto');
const MenuItem = require('../models/MenuItem');

const MENU = {
  Coffee: [['Espresso', 350], ['Americano', 400], ['Cappuccino', 550], ['Latte', 600], ['Mocha', 650]],
  'Matcha & Tea': [['Matcha Latte', 750], ['Iced Matcha', 800], ['Karak Chai', 200], ['Green Tea', 250]],
  'Cold Coffee': [['Cold Coffee', 650], ['Iced Latte', 650], ['Cold Brew', 700]],
  Drinks: [['Lemonade', 300], ['Mint Margarita', 350], ['Mango Shake', 450], ['Soft Drink', 150], ['Water', 100]],
  'Bakery & Desserts': [['Croissant', 350], ['Muffin', 300], ['Donut', 250], ['Brownie', 400], ['Cheesecake', 650], ['Ice Cream', 350], ['Cookie', 200]],
  Mains: [['Beef Steak', 2200], ['Chicken Steak', 1500], ['Burger', 750], ['Pizza', 1400], ['Pasta', 950], ['Biryani', 550], ['Karahi', 1800]],
  'Snacks & Sides': [['Fries', 350], ['Sandwich', 500], ['Club Sandwich', 750], ['Salad', 500], ['Soup', 400]],
};

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const PICTURES = Object.values(MENU).flat().map(([name]) => slug(name));

// Digits only, so any barcode reader and label printer can handle it.
const newBarcode = () => `2${String(crypto.randomInt(0, 1e11)).padStart(11, '0')}`;

// Tenant context required. Adds whatever is not on the menu yet and returns how many that was.
async function addStarter() {
  const have = new Set((await MenuItem.find({ active: true }).select('name')).map((m) => m.name.toLowerCase()));
  const rows = Object.entries(MENU).flatMap(([category, items], group) => items.map(([name, price], i) => {
    const barcode = newBarcode();
    return { name, price, category, barcode, sku: barcode, imageUrl: `/menu/${slug(name)}.png`, sortOrder: group * 100 + i };
  })).filter((m) => !have.has(m.name.toLowerCase()));
  if (rows.length) await MenuItem.insertMany(rows);
  return rows.length;
}

module.exports = { addStarter, newBarcode, CATEGORIES: Object.keys(MENU), PICTURES };
