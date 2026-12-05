import { Pool } from "pg";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import type { PoolConfig } from "pg";

// Explicitly load .env first, then .env.local (higher priority)
// This matches Next.js behavior
const envPath = path.resolve(process.cwd(), ".env");
const envLocalPath = path.resolve(process.cwd(), ".env.local");

// Load .env if exists
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, quiet: true });
}

// Load .env.local if exists (will override .env values)
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true, quiet: true });
}

// Use a global variable to store the pool in development to avoid connection exhaustion
declare global {
  var db_pool: Pool | undefined;
}

export function buildPoolConfig(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const config: PoolConfig = {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  };

  const sslMode = url.searchParams.get("sslmode");
  if (sslMode && sslMode !== "disable") {
    config.ssl = { rejectUnauthorized: false };
  }

  return config;
}

function sanitizeParams(params?: any[]): any[] | undefined {
  if (!params) return params;
  return params.map(val => {
    if (typeof val === "string") {
      const parts = val.split(".");
      if (parts.length === 2 && parts[0].length === 36 && parts[1].length === 64) {
        return parts[0];
      }
    }
    return val;
  });
}

const pool =
  global.db_pool ||
  new Pool({
    ...buildPoolConfig(process.env.DATABASE_URL || ""),
    max: 20,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 30000,
  });

pool.on("error", (err) => {
  console.warn("[DB Pool Background Warning]", err.message);
});

// Diagnostics: log queries slower than SLOW_QUERY_MS and pool saturation (queued requests).
const SLOW_QUERY_MS = Number(process.env.DB_SLOW_QUERY_MS) || 1000;
async function timed<T>(text: any, run: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    return await run();
  } finally {
    const ms = Date.now() - start;
    if (ms >= SLOW_QUERY_MS) {
      const sql = String(typeof text === "string" ? text : text?.text || "").replace(/\s+/g, " ").trim();
      console.warn(`[DB Slow Query] ${ms}ms pool=${pool.totalCount}/${pool.idleCount}idle/${pool.waitingCount}waiting :: ${sql.slice(0, 160)}`);
    }
  }
}
if (!(globalThis as any).__dbPoolMonitor) {
  (globalThis as any).__dbPoolMonitor = setInterval(() => {
    if (pool.waitingCount > 0) {
      console.warn(`[DB Pool Saturated] total=${pool.totalCount} idle=${pool.idleCount} waiting=${pool.waitingCount}`);
    }
  }, 5000);
  (globalThis as any).__dbPoolMonitor.unref?.();
}

// Patch pool.query to automatically sanitize signed session cookies globally and retry on connection drops/timeouts
if (!(pool as any).__isPatched) {
  (pool as any).__isPatched = true;
  const originalPoolQuery = pool.query.bind(pool);
  pool.query = function (this: any, text: any, params?: any[], callback?: any) {
    let newParams = params;
    if (Array.isArray(params)) {
      newParams = sanitizeParams(params);
    }
    let newText = text;
    if (typeof text === 'object' && text !== null && Array.isArray(text.values)) {
      newText = { ...text, values: sanitizeParams(text.values) };
    }
    
    if (typeof callback === 'function') {
      return newParams !== undefined
        ? originalPoolQuery(newText, newParams, callback)
        : originalPoolQuery(newText, callback);
    }

    const executeWithRetry = async (attempts = 3) => {
      for (let i = 0; i < attempts; i++) {
        try {
          return await timed(newText, () => newParams !== undefined
            ? originalPoolQuery(newText, newParams)
            : originalPoolQuery(newText));
        } catch (err: any) {
          const isConnectionError = 
            err.message?.includes('terminated') || 
            err.message?.includes('timeout') || 
            err.message?.includes('Connection') ||
            err.message?.includes('ECONNRESET') ||
            err.message?.includes('idleTimeoutMillis');
            
          if (isConnectionError && i < attempts - 1) {
            console.warn(`[DB Pool Query] Attempt ${i + 1}/${attempts} failed: ${err.message}. Retrying in 1s...`);
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
            continue;
          }
          throw err;
        }
      }
    };
    
    return executeWithRetry();
  } as any;
}

if (process.env.NODE_ENV !== "production") {
  global.db_pool = pool;
}

export const query = (text: string, params?: any[]) => pool.query(text, params);
export const getPool = () => pool;

export const getClient = async () => {
  let client: any = null;
  for (let i = 0; i < 3; i++) {
    try {
      client = await pool.connect();
      break;
    } catch (err: any) {
      const isConnectionError = 
        err.message?.includes('timeout') || 
        err.message?.includes('Connection') || 
        err.message?.includes('terminated');
      if (isConnectionError && i < 2) {
        console.warn(`[DB Pool Connect] Attempt ${i + 1}/3 failed: ${err.message}. Retrying in 1s...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      throw err;
    }
  }

  if (!client.__isPatched) {
    client.__isPatched = true;
    const originalQuery = client.query.bind(client);
    client.query = function (this: any, text: any, params?: any[], callback?: any) {
      let newParams = params;
      if (Array.isArray(params)) {
        newParams = sanitizeParams(params);
      }
      let newText = text;
      if (typeof text === 'object' && text !== null && Array.isArray(text.values)) {
        newText = { ...text, values: sanitizeParams(text.values) };
      }

      if (typeof callback === 'function') {
        return newParams !== undefined
          ? originalQuery(newText, newParams, callback)
          : originalQuery(newText, callback);
      }

      const executeWithRetry = async (attempts = 3) => {
        for (let j = 0; j < attempts; j++) {
          try {
            return await timed(newText, () => newParams !== undefined
              ? originalQuery(newText, newParams)
              : originalQuery(newText));
          } catch (err: any) {
            const isConnectionError = 
              err.message?.includes('terminated') || 
              err.message?.includes('timeout') || 
              err.message?.includes('Connection');
            if (isConnectionError && j < attempts - 1) {
              console.warn(`[DB Client Query] Attempt ${j + 1}/${attempts} failed: ${err.message}. Retrying in 1s...`);
              await new Promise(resolve => setTimeout(resolve, 1000));
              continue;
            }
            throw err;
          }
        }
      };

      return executeWithRetry();
    } as any;
  }

  const checkoutStack = new Error().stack?.split("\n").slice(2, 6).join("\n");
  const holdTimer = setTimeout(() => {
    console.warn(`[DB Client Held] connection checked out >10s, pool=${pool.totalCount}/${pool.idleCount}idle/${pool.waitingCount}waiting\n${checkoutStack}`);
  }, 10000);
  const originalRelease = client.release.bind(client);
  client.release = (...args: any[]) => {
    clearTimeout(holdTimer);
    return originalRelease(...args);
  };

  return client;
};

export const queryClient = getClient;
export default pool;
