const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const CHAT_PATH = /^\/chat\/?$/;

const deny = (status, code, error) => ({ status, code, error });

/**
 * Kimlik doğrulandıktan sonraki kapılar: yetki, CSRF ve kapalı sohbet. Express ve Web (`fetch`) adaptörü aynı kararı
 * kullanır; kimlik kapısı `authLimit.js`, gövde ve kota işleme adaptörlerde kalır.
 *
 * Sıra: yetki (403) → CSRF (403) → sohbet kapalı (404). `null` isteğin geçtiği anlamına gelir; aksi halde
 * `{ status, code, error }` döner. `path` API köküne göredir (ör. `/chat`).
 */
export function evaluateAccess({ method, path, principal, chatAccess, requireCsrf, csrf }) {
  const verb = String(method || 'GET').toUpperCase();
  const isChat = CHAT_PATH.test(path || '');
  const isChatPost = isChat && verb === 'POST';
  if (principal?.isAdmin !== true && (!isChatPost || chatAccess === 'admin')) {
    return principal?.kind === 'chat-client' && !isChatPost
      ? deny(403, 'FORBIDDEN', 'Yalnız sohbet yetkisi var.')
      : deny(403, 'FORBIDDEN', 'Yönetici yetkisi gerekli.');
  }
  if (requireCsrf && !SAFE_METHODS.includes(verb) && csrf !== '1') {
    return deny(403, 'CSRF_REQUIRED', 'İstek doğrulama başlığı eksik.');
  }
  if (isChat && chatAccess === false) return deny(404, 'CHAT_DISABLED', 'Sohbet uç noktası kapalı.');
  return null;
}
