/** Pengganti backend.js di app yang dibangun untuk backend BIONS (metro.config.js). Tidak pernah dipanggil di sana. */
export const watchOrders = () => {};
export const answer = async () => {
  throw new Error('Tiruan Firebase tidak ikut di app ini');
};
