// Forces every query/write on a model to be scoped to the current restaurant.
const { AsyncLocalStorage } = require('node:async_hooks');
const mongoose = require('mongoose');

const als = new AsyncLocalStorage();
const inContext = (store, fn) => als.run(store, async () => {
  const result = fn();
  // Mongoose queries execute on later promise ticks; retain the context on the query too.
  if (result && typeof result === 'object' && typeof result.then === 'function') {
    result._tenantContext = store;
  }
  return await result;
});
const runWithTenant = (restaurantId, fn) => inContext({ restaurantId: String(restaurantId) }, fn);
const runAsSystem = (fn) => inContext({ system: true }, fn); // explicit, greppable bypass
const ctx = (query) => (query && query._tenantContext) || als.getStore();

const QUERY_OPS = [
  'find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'countDocuments',
];

function tenantScope(schema) {
  schema.add({
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
  });

  QUERY_OPS.forEach((op) => {
    schema.pre(op, async function () {
      const c = ctx(this);
      if (!c) throw new Error(`Tenant context missing for ${op}`);
      if (c.system) return;
      const u = this.getUpdate && this.getUpdate();
      if (u && (u.restaurantId || (u.$set && u.$set.restaurantId))) {
        throw new Error('restaurantId cannot be modified');
      }
      this.where({ restaurantId: c.restaurantId }); // overrides any caller-supplied value
    });
  });

  schema.pre('aggregate', async function () {
    const c = ctx(this);
    if (!c) throw new Error('Tenant context missing for aggregate');
    if (c.system) return;
    this.pipeline().unshift({ $match: { restaurantId: new mongoose.Types.ObjectId(c.restaurantId) } });
  });

  schema.pre('validate', async function () {
    const c = ctx();
    if (!c) throw new Error('Tenant context missing for save');
    if (c.system) return;
    if (this.restaurantId && String(this.restaurantId) !== c.restaurantId) {
      throw new Error('Cross-tenant write blocked');
    }
    this.restaurantId = c.restaurantId;
  });

  schema.pre('insertMany', async function (next, docs) {
    const c = ctx();
    if (!c) throw new Error('Tenant context missing for insertMany');
    if (c.system) return;
    docs.forEach((d) => { d.restaurantId = c.restaurantId; });
  });
}

module.exports = { tenantScope, runWithTenant, runAsSystem };
