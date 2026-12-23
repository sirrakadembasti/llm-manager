import { checkBasicAuth, checkBearerToken } from './auth.js';
import { Router, json } from 'express';
import { LLMError, ErrorCodes } from './errors.js';
import { generateProfileResponse, classifyLLMError } from './runtime.js';
import { PROVIDERS, CATALOG_VERSION, CATALOG_UPDATED_AT, validateProviderUrl } from './providers.js';
import { createLLMProfileStore } from './profileStore.js';
import { createRateLimiter } from './rateLimit.js';
import { createAuthPolicy, checkLockout, settleCredential } from './authLimit.js';
import { evaluateAccess } from './accessPolicy.js';
import { sseFrame, sseErrorFrame } from './sse.js';
import { sanitizeRequestId, createStructuredLogger, redact } from './logger.js';
import {
  CSRF_HEADER,
  SAFE_METHODS,
  isValidMountPath,
  createUiAssets,
  createLLMManager,
  createUsageTracker,
  MESSAGES,
  getErrorMessage,
  PACKAGE_VERSION
} from './core.js';

export {
  LLMError,
  ErrorCodes,
  generateProfileResponse,
  classifyLLMError,
  PROVIDERS,
  CATALOG_VERSION,
  CATALOG_UPDATED_AT,
  PACKAGE_VERSION,
  validateProviderUrl,
  createLLMProfileStore,
  createRateLimiter,
  createStructuredLogger,
  createUsageTracker,
  MESSAGES,
  getErrorMessage,
  redact,
  sanitizeRequestId
};
export { CSRF_HEADER, SAFE_METHODS, isValidMountPath, createUiAssets, createLLMManager };

/** @deprecated `@sirrakadembasti/llm-manager/init` alt yolunu kullanın. */
export async function runInteractiveInit(...a) {
  return (await import('./init.js')).runInteractiveInit(...a);
}
/** @deprecated `@sirrakadembasti/llm-manager/init` alt yolunu kullanın. */
export async function probeAndOpenBrowser(...a) {
  return (await import('./init.js')).probeAndOpenBrowser(...a);
}
/** @deprecated `@sirrakadembasti/llm-manager/init` alt yolunu kullanın. */
export async function initLLMProject(...a) {
  return (await import('./init.js')).initLLMProject(...a);
}
/** @deprecated `@sirrakadembasti/llm-manager/init` alt yolunu kullanın. */
export async function verifyIntegration(...a) {
  return (await import('./init.js')).verifyIntegration(...a);
}
/** @deprecated `@sirrakadembasti/llm-manager/init` alt yolunu kullanın. */
export async function injectIntoEntryFile(...a) {
  return (await import('./init.js')).injectIntoEntryFile(...a);
}

const COMMON_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY'
};
const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function createBasicAuth({ user = 'admin', password, rateLimit = true, logger } = {}) {
  if (!password) {
    throw new LLMError(ErrorCodes.RUNTIME_OPTIONS_INVALID, 'Basic Auth için parola (adminPassword) zorunludur.', {
      status: 500,
      retryable: false
    });
  }
  const capacity = rateLimit?.authFailuresPerMinute ?? 10;
  const authPolicy = rateLimit !== false ? createAuthPolicy({ capacity }) : null;
  const authLogger = createStructuredLogger(logger);

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
    const authorization = req.get('Authorization') || '';
    let outcome = checkLockout(authPolicy, ip);
    if (!outcome) {
      const authentication = checkBasicAuth(authorization, { user, password });
      outcome = settleCredential(authPolicy, ip, authorization, authentication.ok ? authentication.principal : null);
    }
    if (outcome.denied) {
      const { status, code, error, headers } = outcome.denied;
      if (outcome.failed) authLogger.warn('auth.failed', { ip, requestId: req.requestId });
      res.set(headers);
      return res.status(status).json({ code, error, requestId: req.requestId });
    }
    req.user = outcome.principal;
    next();
  };
}

export function mountLLMManagement(
  app,
  {
    dataDir,
    filePath,
    encryptionKey,
    allowLocalHttp,
    allowedPrivateHosts = [],
    store = createLLMProfileStore({ dataDir, filePath, encryptionKey, allowLocalHttp, allowedPrivateHosts }),
    requireAuth,
    adminPassword,
    adminUser = 'admin',
    chatTokens = process.env.LLM_CHAT_TOKENS,
    generate,
    apiPath = '/api/llm',
    pagePath = '/llm',
    requireCsrf = true,
    chatAccess = 'authenticated',
    chatOverrides = 'admin',
    health = true,
    usageLog = false,
    homeUrl = '/',
    limits,
    bodyLimit,
    rateLimit,
    logger,
    testMessages,
    validateTestReply,
    ...managerOptions
  } = {}
) {
  const authMiddleware =
    typeof requireAuth === 'function'
      ? requireAuth
      : adminPassword
        ? createBasicAuth({ user: adminUser, password: adminPassword, rateLimit, logger })
        : null;
  if (!authMiddleware) throw new Error('LLM yönetimi için requireAuth veya adminPassword zorunludur.');
  if (![apiPath, pagePath].every(isValidMountPath)) throw new Error('Geçersiz eklenti mount yolu.');
  if (!['authenticated', 'admin', false].includes(chatAccess)) throw new Error('Geçersiz chatAccess ayarı.');

  const admin = (req, res, next) =>
    req.user?.isAdmin === true ? next() : res.status(403).json({ error: 'Yönetici yetkisi gerekli.' });
  const requestIdMiddleware = (req, res, next) => {
    const requestId = sanitizeRequestId(req.get('x-request-id'));
    res.set('x-request-id', requestId);
    req.requestId = requestId;
    const sendJson = res.json;
    res.json = function (body) {
      if (this.statusCode >= 400 && body && typeof body === 'object' && !Array.isArray(body)) {
        body = { ...body, requestId };
      }
      return sendJson.call(this, body);
    };
    next();
  };
  const securityHeaders = (_req, res, next) => {
    res.set(COMMON_HEADERS);
    next();
  };
  const rejectChatToken = (req, res, next) =>
    checkBearerToken(req.get('Authorization'), chatTokens)
      ? res.status(403).json({ error: 'Yalnız sohbet yetkisi var.', code: 'FORBIDDEN' })
      : next();
  const protectPage = [requestIdMiddleware, securityHeaders, rejectChatToken, authMiddleware, admin];

  const { html, script } = createUiAssets({ apiPath, pagePath, homeUrl });
  app.get(pagePath, ...protectPage, (_req, res) => {
    res.set('Content-Security-Policy', PAGE_CSP).type('html').send(html);
  });
  app.get(`${pagePath}/llm-ui.js`, ...protectPage, (_req, res) => res.type('text/javascript').send(script));

  const manager = createLLMManager({
    ...managerOptions,
    allowedPrivateHosts,
    adminUser,
    adminPassword,
    chatTokens,
    store,
    dataDir,
    filePath,
    encryptionKey,
    generate,
    testMessages,
    validateTestReply,
    limits,
    chatOverrides,
    chatAccess,
    rateLimit,
    logger,
    health,
    usageLog,
    homeUrl,
    ...(allowLocalHttp !== undefined ? { allowLocalHttp } : {})
  });
  const router = Router();
  router.use(requestIdMiddleware);
  router.use(securityHeaders);
  router.use((req, res, next) => {
    const isHealthRoute = /^\/health\/?$/.test(req.path || '');
    if (isHealthRoute) {
      if (health === false) {
        return res.status(404).json({ error: 'Sağlık uç noktası kapalı.', code: 'HEALTH_DISABLED' });
      }
      return next();
    }
    const bearer = checkBearerToken(req.get('Authorization'), chatTokens);
    if (bearer) {
      req.user = bearer;
      return next();
    }
    return authMiddleware(req, res, next);
  });
  // Yetki, CSRF ve kapalı sohbet kararları Web adaptörüyle ortaktır (accessPolicy.js).
  router.use((req, res, next) => {
    if (/^\/health\/?$/.test(req.path || '')) return next();
    const denial = evaluateAccess({
      method: req.method,
      path: req.path,
      principal: req.user,
      chatAccess,
      requireCsrf,
      csrf: req.get(CSRF_HEADER)
    });
    return denial ? res.status(denial.status).json({ error: denial.error, code: denial.code }) : next();
  });

  const jsonParser = json({ limit: bodyLimit ?? limits?.maxBodyBytes ?? 256 * 1024 });
  // Express 5 host'un body-parser 2 sürümü `req._body` işaretini koymaz; Express 4 ayrıştırıcısı tüketilmiş akışı
  // yeniden okuyup "stream is not readable" verir. Yalnız akış gerçekten okunduysa host'un gövdesi korunur.
  router.use((req, res, next) => (req.body !== undefined && req.readableEnded ? next() : jsonParser(req, res, next)));
  router.use((error, req, res, next) => {
    if (error.type !== 'entity.too.large' && error.type !== 'entity.parse.failed') return next(error);
    const tooLarge = error.type === 'entity.too.large';
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'Gövde boyutu sınırı aştı.' : 'Geçersiz JSON gövdesi.',
      code: tooLarge ? 'BODY_TOO_LARGE' : 'BODY_INVALID',
      requestId: req.requestId
    });
  });
  router.use(async (req, res, next) => {
    try {
      const abortController = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      };
      res.on('close', onClose);

      const result = await manager.handle({
        method: req.method,
        path: req.path,
        query: req.query,
        body: req.body,
        // A host requireAuth that sets no req.user is an authenticated non-admin, not the trusted in-process caller.
        principal: req.user ?? { isAdmin: false, kind: 'host' },
        requestId: req.requestId,
        clientKey: req.ip,
        signal: abortController.signal
      });
      if (!result) return next();

      if (result.isStream && result.stream) {
        res.writeHead(200, {
          ...COMMON_HEADERS,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'x-request-id': req.requestId
        });

        try {
          for await (const chunk of result.stream) {
            if (abortController.signal.aborted) break;
            const frame = sseFrame(chunk);
            if (frame) res.write(frame);
          }
        } catch (err) {
          res.write(sseErrorFrame(err, { principal: req.user, requestId: req.requestId }));
        } finally {
          res.off('close', onClose);
          res.end();
        }
        return;
      }

      if (result.body === undefined) return res.sendStatus(result.status);
      if (result.status === 429 && result.body?.retryAfterSec) {
        res.set('Retry-After', String(result.body.retryAfterSec));
      }
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  app.use(apiPath, router);
  return Object.assign(router, {
    store,
    ask: manager.ask,
    stream: manager.stream,
    fetch: manager.fetch,
    close: manager.close
  });
}
