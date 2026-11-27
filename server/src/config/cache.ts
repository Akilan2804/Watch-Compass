import NodeCache from 'node-cache';

// Default TTL: 1 hour (3600s), check period: 10 minutes
const cache = new NodeCache({ stdTTL: 3600, checkperiod: 600 });

export const getCache = <T>(key: string): T | undefined => {
  return cache.get<T>(key);
};

export const setCache = <T>(key: string, value: T, ttl?: number): void => {
  if (ttl !== undefined) {
    cache.set(key, value, ttl);
  } else {
    cache.set(key, value);
  }
};

export const deleteCache = (key: string): void => {
  cache.del(key);
};

export const flushCache = (): void => {
  cache.flushAll();
};

export default cache;
