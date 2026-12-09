'use strict';

// UI language is a browser preference independent of subtitle language.
const viewerLanguages = {
  en: { name: 'English', short: 'EN', flag: 'us' },
  'zh-CN': { name: '简体中文', short: 'ZH', flag: 'cn' },
  es: { name: 'Español', short: 'ES', flag: 'es' },
  id: { name: 'Bahasa Indonesia', short: 'ID', flag: 'id' },
};
const hiddenViewerLanguages = new Set(['zh-CN']);
const viewerLocaleKey = 'lumareel.v1.ui-language';
function canSelectUiLanguage(code) {
  return Object.hasOwn(viewerLanguages, code) && !hiddenViewerLanguages.has(code);
}
function preferredUiLanguage(saved, preferred) {
  if (canSelectUiLanguage(saved)) return saved;
  for (const locale of preferred) {
    const base = String(locale).toLowerCase().split('-')[0];
    const code = base === 'zh' ? 'zh-CN' : base;
    if (canSelectUiLanguage(code)) return code;
  }
  return 'en';
}
let uiLanguage = (() => {
  let saved = '';
  try { saved = localStorage.getItem(viewerLocaleKey); } catch {}
  return preferredUiLanguage(saved, navigator.languages || [navigator.language]);
})();

const viewerText = {
  'Bonus {n}': ['含赠币 {n}', 'Incluye {n} de bono'],
  'Episode unlock':['单集解锁','Episodio desbloqueado'], 'Bonus coins':['充值赠币','Monedas de bono'], 'Wallet adjustment':['钱包调整','Ajuste de saldo'],
  'coins': ['金币','monedas'],
  'Unlocked': ['已解锁','Desbloqueado'],
  'Episode · {n} coins': ['本集 · {n} 金币','Episodio · {n} monedas'],
  'Series · {n} coins': ['整剧 · {n} 金币','Serie · {n} monedas'],
  'Balance · {n} coins': ['当前余额 · {n} 金币','Saldo · {n} monedas'],
  'Pay {n} coins': ['确认支付 {n} 金币','Pagar {n} monedas'],
  'Unlock episode with coins': ['用金币购买本集','Comprar este episodio'],
  'Unlock series with coins': ['用金币购买整剧','Comprar la serie'],
  'Episode {n} only': ['仅解锁第 {n} 集','Solo el episodio {n}'],
  'Full series price applies even if you own individual episodes.': ['已购单集不抵扣整剧价格。','Los episodios comprados no reducen el precio de la serie.'],
  'Membership': ['会员', 'Membresía'],
  'View membership plans': ['查看会员套餐', 'Ver planes de membresía'],
  '1-week membership': ['包周 · 7 天', 'Membresía de 1 semana'],
  '1-month membership': ['包月 · 1 个月', 'Membresía de 1 mes'],
  '3-month membership': ['包季 · 3 个月', 'Membresía de 3 meses'],
  '1-year membership': ['包年 · 1 年', 'Membresía de 1 año'],
  'Active until {date}': ['会员有效至 {date}', 'Membresía activa hasta {date}'],
  'Expired on {date}': ['会员已于 {date} 到期', 'Venció el {date}'],
  'No active membership': ['当前没有会员', 'Sin membresía activa'],
  'Watch included episodes while your membership is active. One payment, with no automatic renewal.': [
    '会员期内可看站内支持会员观看的剧集。一次付款，到期结束。',
    'Mira los episodios incluidos mientras tu membresía esté activa. Pago único, sin renovación automática.',
  ],
  'No membership plans are available.': ['暂无可购买的会员套餐。', 'No hay planes de membresía disponibles.'],
  'Membership plans could not be loaded.': ['会员套餐加载失败。', 'No se pudieron cargar los planes de membresía.'],
  'Loading membership…': ['正在读取会员套餐…', 'Cargando membresía…'],
  'Membership is ready': ['会员权益已生效', 'Tu membresía está activa'],
  'Language': ['界面语言', 'Idioma'],
  'Skip to content': ['跳到正文', 'Saltar al contenido'],
  'LumaReel home': ['LumaReel 首页', 'Inicio de LumaReel'],
  'Main navigation': ['主导航', 'Navegación principal'],
  'Discover': ['发现', 'Descubrir'], 'Home': ['首页', 'Inicio'],
  'For you': ['推荐', 'Para ti'], 'Rewards': ['福利', 'Premios'],
  'My library': ['我的片库', 'Mi biblioteca'], 'Me': ['我的', 'Perfil'],
  'Search series': ['搜索短剧', 'Buscar series'], 'Treasure chest · Rewards': ['宝箱 · 福利', 'Cofre de premios'],
  'Loading series…': ['正在加载短剧…', 'Cargando series…'], 'Loading…': ['正在加载…', 'Cargando…'],
  'Loading episodes…': ['正在加载剧集…', 'Cargando episodios…'],
  'Loading video…': ['正在加载视频…', 'Cargando el vídeo…'],
  'The video is buffering. You can retry from this point.': ['视频正在缓冲，可以从当前位置重试。', 'El vídeo está cargando. Puedes reintentar desde este punto.'],
  'Network disconnected. Playback can resume when you reconnect.': ['网络已断开，重新联网后可继续播放。', 'Se perdió la conexión. Podrás continuar al reconectarte.'],
  'Video could not play. Retry from this point.': ['视频暂时无法播放，可以从当前位置重试。', 'No se pudo reproducir el vídeo. Reintenta desde este punto.'],
  'Short dramas': ['短剧', 'Series cortas'], 'Categories': ['短剧分类', 'Categorías'],
  'All': ['全部', 'Todas'], 'All genres': ['全部分类', 'Todas las categorías'],
  'Filter by genre': ['按分类筛选', 'Filtrar por categoría'], 'Uncategorized': ['未分类', 'Sin categoría'],
  'No series in this category yet.': ['这个分类暂时没有短剧。', 'Aún no hay series en esta categoría.'],
  'Must watch': ['必看推荐', 'Imprescindibles'], 'New dramas': ['最新短剧', 'Novedades'],
  'Popular chart': ['热播榜', 'Más populares'], 'See all': ['查看全部', 'Ver todo'],
  'See all: {title}': ['查看全部{title}', 'Ver todo: {title}'],
  'Browse series': ['浏览短剧', 'Explorar series'], 'Close': ['关闭', 'Cerrar'], 'Back': ['返回', 'Volver'],
  'Search': ['搜索', 'Buscar'], 'Title or genre': ['剧名或分类', 'Título o categoría'],
  'Search by title or genre': ['搜索剧名或分类', 'Buscar por título o categoría'],
  'Search results': ['搜索结果', 'Resultados'], 'Trending searches': ['热门搜索', 'Búsquedas populares'],
  'More trending searches': ['换一批热门搜索', 'Más búsquedas populares'], 'Popular now': ['正在热播', 'Tendencias'],
  'No series match your search.': ['没有找到匹配的短剧。', 'No se encontraron series.'],
  'Featured dramas': ['精选短剧', 'Series destacadas'],
  'Previous posters': ['上一组海报', 'Carteles anteriores'], 'Next posters': ['下一组海报', 'Más carteles'],
  'Recommended series': ['推荐短剧', 'Series recomendadas'],
  'Watch now': ['立即观看', 'Ver ahora'], 'Select {title}': ['选择《{title}》', 'Seleccionar {title}'],
  'Watch {title}, {genre}': ['观看《{title}》，{genre}', 'Ver {title}, {genre}'],
  '{n} episode': ['{n} 集', '{n} episodio'], '{n} episodes': ['{n} 集', '{n} episodios'],
  '{n} free episode': ['免费 {n} 集', '{n} episodio gratis'], '{n} free episodes': ['免费 {n} 集', '{n} episodios gratis'],
  '{n} EP': ['{n} 集', '{n} EP'], '{listed} episodes listed out of {total}': ['共 {total} 集，已收录 {listed} 集', '{listed} episodios de {total}'],
  'Continue · Episode {n}': ['续看 · 第 {n} 集', 'Continuar · Episodio {n}'],
  'Continue watching': ['继续观看', 'Seguir viendo'],
  'Continue watching · Episode {n}': ['继续观看 · 第 {n} 集', 'Seguir viendo · Episodio {n}'],
  'Dismiss continue watching': ['收起续看提醒', 'Ocultar aviso para continuar'],
  'My list': ['我的追剧', 'Mi lista'], 'Saved': ['已收藏', 'Guardada'],
  'Remove {title} from my list': ['将《{title}》移出追剧列表', 'Quitar {title} de mi lista'],
  'Save {title} to my list': ['收藏《{title}》', 'Guardar {title} en mi lista'],
  'Added to my list': ['已加入追剧列表', 'Añadida a mi lista'],
  'Removed from my list': ['已移出追剧列表', 'Eliminada de mi lista'],
  'No series available': ['暂无短剧', 'No hay series disponibles'],
  'Check back when new episodes have been added.': ['有新剧上线时再来看看吧。', 'Vuelve cuando se añadan nuevos episodios.'],
  'My profile': ['个人中心', 'Mi perfil'], 'My wallet': ['我的钱包', 'Mi billetera'],
  'Email': ['邮箱', 'Correo electrónico'], 'Password': ['密码', 'Contraseña'],
  'At least 8 characters': ['至少 8 个字符', 'Al menos 8 caracteres'],
  'Browsing as a guest': ['当前以游客身份浏览', 'Estás navegando como invitado'],
  'Signed in': ['已登录', 'Sesión iniciada'], 'Sign in': ['登录', 'Iniciar sesión'],
  'Sign out': ['退出登录', 'Cerrar sesión'], 'Create account': ['创建账号', 'Crear cuenta'],
  'Create an account to keep your purchases': ['创建账号，跨设备找回购买记录', 'Crea una cuenta para conservar tus compras'],
  'Already have an account? Sign in': ['已有账号？登录', '¿Ya tienes cuenta? Inicia sesión'],
  'Create an account instead': ['改为创建账号', 'Crear una cuenta'],
  'Signing in…': ['正在登录…', 'Iniciando sesión…'], 'Creating account…': ['正在创建账号…', 'Creando la cuenta…'],
  'Continue to payment': ['继续付款', 'Continuar al pago'],
  'Confirm demo payment': ['确认模拟付款', 'Confirmar pago de prueba'],
  'Added to your point balance': ['计入你的金币余额', 'Se suma a tu saldo de puntos'],
  'Enter a valid email address.': ['请输入有效的邮箱地址。', 'Ingresa un correo electrónico válido.'],
  'Use a password of 8 to 128 characters.': ['请使用 8 至 128 个字符的密码。', 'Usa una contraseña de 8 a 128 caracteres.'],
  'Complete human verification to continue.': ['请完成人机验证。', 'Completa la verificación humana.'],
  'Human verification failed. Try again.': ['人机验证未通过，请重试。', 'La verificación humana falló. Inténtalo de nuevo.'],
  'Human verification is temporarily unavailable. Try again later.': ['人机验证暂不可用，请稍后重试。', 'La verificación humana no está disponible. Inténtalo más tarde.'],
  'The email or password is incorrect.': ['邮箱或密码不正确。', 'El correo o la contraseña no son correctos.'],
  'Could not create an account. Sign in or use a different email.': ['无法创建账号，请登录或换一个邮箱。', 'No se pudo crear la cuenta. Inicia sesión o usa otro correo.'],
  'Too many attempts. Try again later.': ['尝试过于频繁，请稍后再试。', 'Demasiados intentos. Inténtalo más tarde.'],
  'Sign in or create an account to continue.': ['请先登录或创建账号。', 'Inicia sesión o crea una cuenta para continuar.'],
  'Viewing and purchases': ['观看和购买', 'Reproducción y compras'],
  'Your list and viewing progress stay in this browser. Sign in on another device to see your account’s purchases and points.': [
    '追剧和观看进度留在当前浏览器。在其他设备登录可查看账号的购买记录和金币。',
    'Tu lista y tu progreso se guardan en este navegador. Inicia sesión en otro dispositivo para ver tus compras y puntos.',
  ],
  'Details': ['明细', 'Detalles'], 'Shop': ['金币商店', 'Tienda'], 'pts': ['金币', 'pts'],
  'My shows': ['我的短剧', 'Mis series'], 'Watchlist': ['追剧列表', 'Mi lista'],
  'History': ['观看历史', 'Historial'], 'Unlocked': ['已解锁', 'Desbloqueadas'],
  'My unlocks': ['我的解锁', 'Mis desbloqueos'], 'My orders': ['我的订单', 'Mis pedidos'],
  'Point history': ['金币明细', 'Historial de puntos'], 'Purchases & help': ['购买与帮助', 'Compras y ayuda'],
  'My points': ['我的金币', 'Mis puntos'], 'points': ['金币', 'puntos'],
  'Point shop': ['金币商店', 'Tienda de puntos'], 'Transactions': ['金币流水', 'Movimientos'],
  'Get points': ['获取金币', 'Obtener puntos'],
  'Point purchases are currently unavailable.': ['金币充值暂未开放。', 'La compra de puntos no está disponible por ahora.'],
  'Points unlock included episodes. A purchase is credited when payment is confirmed.': [
    '金币可兑换本站开放的剧集，充值确认到账后才会增加余额。',
    'Los puntos desbloquean los episodios incluidos. La compra se acredita al confirmarse el pago.',
  ],
  'Daily check-in': ['每日签到', 'Registro diario'], 'Check-in rules': ['签到规则', 'Reglas del registro diario'],
  'Collected': ['已签到', 'Registrado'], 'Missed': ['未签到', 'Omitido'], 'Today': ['今天', 'Hoy'],
  '+{n} pts': ['+{n} 金币', '+{n} pts'], 'Check in · +{n} pts': ['签到 · +{n} 金币', 'Registrarme · +{n} pts'],
  'Collected today': ['今日已签到', 'Registrado hoy'], 'Check in': ['签到', 'Registrarme'],
  'Daily points collected': ['签到金币已到账', 'Puntos diarios acreditados'],
  'Already collected today': ['今天已经签过到', 'Ya te registraste hoy'],
  'Check in once per day for {n} points. The day resets at 00:00 UTC.': [
    '每天可签到一次，获得 {n} 金币。签到按 UTC 00:00 重置，北京时间为上午 8 点。',
    'Regístrate una vez al día para recibir {n} puntos. El día se reinicia a las 00:00 UTC.',
  ],
  'Starter tasks': ['新手任务', 'Tareas iniciales'], 'Daily tasks': ['每日任务', 'Tareas diarias'],
  'First check-in': ['首次签到', 'Primer registro diario'],
  'Watch your first episode': ['观看第一集', 'Mira tu primer episodio'],
  'Watch 5 episodes': ['观看 5 集', 'Mira 5 episodios'], 'Watch 10 episodes': ['观看 10 集', 'Mira 10 episodios'],
  'Top up your wallet': ['完成一次金币充值', 'Recarga tu billetera'],
  'Claim': ['领取', 'Reclamar'], 'Claimed': ['已领取', 'Reclamado'], 'Watch': ['去观看', 'Ver'],
  'Reward added to your wallet': ['奖励已发到钱包', 'Recompensa acreditada'],
  'Reward already claimed': ['该奖励已领取', 'Ya reclamaste esta recompensa'],
  'This task is not complete yet.': ['任务还没完成。', 'Esta tarea aún no está completa.'],
  'This task is unavailable.': ['此任务暂不可用。', 'Esta tarea no está disponible.'],
  'Could not update rewards. Please try again.': ['福利更新失败，请重试。', 'No se pudieron actualizar los premios. Inténtalo de nuevo.'],
  'Each eligible episode counts once per day after 10 seconds of valid playback. Daily tasks reset at 00:00 UTC.': [
    '每集有效播放累计 10 秒后计入任务，同一集当天只计一次。每日任务按 UTC 00:00 重置。',
    'Cada episodio apto cuenta una vez al día tras 10 segundos de reproducción válida. Las tareas diarias se reinician a las 00:00 UTC.',
  ],
  'Return to {title}': ['返回《{title}》', 'Volver a {title}'], 'View': ['查看', 'Ver'],
  '{series} series · {episodes} individual episodes': [
    '{series} 部整剧 · {episodes} 集单集', '{series} series · {episodes} episodios individuales',
  ],
  'No point activity yet': ['暂无金币记录', 'Aún no hay actividad de puntos'],
  'Daily check-ins, point purchases and series unlocks will appear here.': [
    '签到、金币充值和兑换短剧的记录都会显示在这里。', 'Aquí aparecerán tus registros, compras de puntos y desbloqueos.',
  ],
  'Explore rewards': ['查看福利', 'Explorar premios'], 'Points purchase': ['金币充值', 'Compra de puntos'],
  'Series unlock': ['兑换短剧', 'Desbloqueo de serie'], 'Series gift': ['短剧送礼', 'Regalo a una serie'],
  'Point activity': ['金币记录', 'Actividad de puntos'],
  '{n} points': ['{n} 金币', '{n} puntos'],
  'Points added to your wallet': ['充值金币已到账', 'Puntos acreditados en tu billetera'],
  'Order ID': ['订单号', 'Número de pedido'],
  'Amount': ['金额', 'Importe'],
  'Payment': ['支付方式', 'Forma de pago'],
  'Paid at': ['付款时间', 'Fecha de pago'],
  'Paid': ['已支付', 'Pagado'],
  'Pending': ['待确认', 'Pendiente'],
  'Cancelled': ['已取消', 'Cancelado'],
  'Local demo': ['本地演示', 'Demostración local'],
  'Check payment status': ['查询支付状态', 'Consultar el estado del pago'],
  'Checking payment': ['正在查询支付', 'Consultando el pago'],
  'Checking payment…': ['正在查询…', 'Consultando…'],
  'We are checking this order with the server.': ['正在向服务器核对这笔订单。', 'Estamos verificando este pedido con el servidor.'],
  'Payment pending': ['等待到账', 'Pago pendiente'],
  'Waiting for your payment provider to confirm this order.': ['正在等待支付渠道确认这笔订单。', 'Esperando que el proveedor confirme este pedido.'],
  'Your order is waiting for a payment confirmation. You can check its status again.': [
    '这笔订单暂未确认到账，可稍后再查同一笔订单。', 'El pago de este pedido aún no está confirmado. Puedes volver a consultarlo.'],
  'Checkout closed': ['已退出收银台', 'Se cerró la pantalla de pago'],
  'Payment not completed': ['支付未完成', 'Pago no completado'],
  'The payment provider did not confirm this order. You can start again from the purchase page.': [
    '支付渠道未确认这笔订单，可以返回购买页面重新下单。', 'El proveedor no confirmó este pedido. Puedes volver a la página de compra.'],
  'There is no confirmed payment yet. Check again if you already paid.': [
    '暂未确认到账。如果已付款，请再次查询这笔订单。', 'El pago aún no se ha confirmado. Si ya pagaste, vuelve a consultar el pedido.'],
  'Could not check payment': ['暂时查不到支付状态', 'No se pudo consultar el pago'],
  'This order is unavailable. Sign in to the account used for payment.': [
    '暂时查不到这笔订单，请登录付款时使用的账号。', 'No se encontró el pedido. Inicia sesión con la cuenta que usaste para pagar.'],
  'You are offline. Reconnect and check the same order again.': [
    '网络已断开，重新联网后请再查询这笔订单。', 'Estás sin conexión. Reconéctate y consulta el mismo pedido.'],
  'The order could not be checked. Try again without starting a new payment.': [
    '暂时查不到结果，请稍后查询这笔订单，避免重复付款。', 'No se pudo verificar el pedido. Reintenta la consulta antes de volver a pagar.'],
  'Back to series': ['返回原剧集', 'Volver a la serie'],
  'Back to purchase page': ['返回购买页面', 'Volver a la página de compra'],
  'Payment confirmed. Your purchase is ready.': ['已确认到账，购买权益已生效。', 'Pago confirmado. Tu compra está disponible.'],
  'Demo checkout simulates a successful payment. No money is charged.': [
    '这是模拟付款，不会扣费。', 'Este pago de prueba no genera ningún cargo.',
  ],
  'Stripe will open a secure checkout. Your purchase is available after payment confirmation.': [
    '接下来会打开 Stripe 收银台，确认付款后即可使用。', 'Stripe abrirá el pago seguro. La compra se activa al confirmarse el pago.',
  ],
  'Creating your order…': ['正在创建订单…', 'Creando tu pedido…'],
  'Confirming demo payment…': ['正在确认模拟付款…', 'Confirmando el pago de prueba…'],
  'Settings': ['设置', 'Ajustes'],
  'Following': ['已关注', 'Siguiendo'], 'Episodes': ['选集', 'Episodios'],
  'More episodes': ['更多剧集', 'Más episodios'], 'Choose episode': ['选择集数', 'Elegir episodio'],
  'Open rewards': ['打开福利', 'Abrir premios'], 'Save series': ['收藏短剧', 'Guardar serie'],
  'Share episode link': ['分享分集链接', 'Compartir enlace del episodio'],
  'Like series': ['点赞', 'Me gusta'], 'Comments': ['评论', 'Comentarios'], 'Next': ['下一条', 'Siguiente'],
  'Previous': ['上一条', 'Anterior'], 'Mute': ['静音', 'Silenciar'], 'Unmute': ['取消静音', 'Activar sonido'],
  'Remove saved series': ['取消收藏', 'Quitar de mi lista'], 'Unlike series': ['取消点赞', 'Quitar me gusta'],
  'Swipe up for next series': ['上滑看下一部', 'Desliza hacia arriba para ver otra serie'],
  'Swipe up for next episode': ['上滑看下一集', 'Desliza hacia arriba para ver otro episodio'],
  'Playback progress': ['播放进度', 'Progreso de reproducción'], 'Play or pause video': ['播放或暂停', 'Reproducir o pausar'],
  'Gift points to this series': ['赠送金币', 'Regalar puntos a esta serie'],
  'Episode {n}': ['第 {n} 集', 'Episodio {n}'], 'Watch {title}': ['观看《{title}》', 'Ver {title}'],
  'Episode {n}, unavailable': ['第 {n} 集，暂时无法播放', 'Episodio {n}, no disponible'],
  'Video unavailable': ['暂时无法播放', 'Video no disponible'],
  'Subtitles': ['字幕', 'Subtítulos'], 'Auto': ['自动', 'Auto'], 'Off': ['关闭', 'Desactivados'],
  'Wallet unavailable': ['钱包暂不可用', 'Billetera no disponible'],
  'Unable to load point balance.': ['暂时无法读取金币余额。', 'No se pudo cargar el saldo de puntos.'],
  'Try again': ['重试', 'Reintentar'],
};
function ui(text, values = {}) {
  let translated = text;
  if (uiLanguage === 'id' && Object.hasOwn(viewerTextId, text)) translated = viewerTextId[text];
  if ((uiLanguage === 'zh-CN' || uiLanguage === 'es') && Object.hasOwn(viewerText, text))
    translated = viewerText[text][uiLanguage === 'zh-CN' ? 0 : 1];
  return translated.replace(/\{(\w+)\}/g, (original, key) => values[key] ?? original);
}
function uiEpisodes(n) {
  return ui(n === 1 ? '{n} episode' : '{n} episodes', { n });
}
function updateUiShell() {
  document.documentElement.lang = uiLanguage;
  for (const [attribute, property] of [['data-ui', 'textContent'], ['data-ui-aria', 'aria-label'], ['data-ui-title', 'title']]) {
    for (const el of document.querySelectorAll('[' + attribute + ']')) {
      const text = ui(el.getAttribute(attribute));
      if (property === 'textContent') el.textContent = text;
      else el.setAttribute(property, text);
    }
  }
  const language = viewerLanguages[uiLanguage];
  for (const picker of document.querySelectorAll('.language-picker')) {
    if (!picker.firstElementChild) {
      picker.innerHTML = '<summary><img class="language-flag" alt=""><span></span></summary>' +
        '<div class="language-options">' +
        Object.entries(viewerLanguages).filter(([code]) => canSelectUiLanguage(code)).map(([code, option]) =>
          '<button type="button" data-ui-language="' + code + '" lang="' + code +
          '" aria-label="' + option.name + '"><img class="language-flag" src="/assets/flags/' + option.flag + '.png" alt="">' +
          '<span>' + option.short + '</span></button>').join('') + '</div>';
    }
    const summary = picker.querySelector('summary');
    summary.setAttribute('aria-label', ui('Language'));
    summary.title = language.name;
    summary.querySelector('img').src = '/assets/flags/' + language.flag + '.png';
    summary.querySelector('span').textContent = language.short;
    for (const option of picker.querySelectorAll('[data-ui-language]'))
      option.setAttribute('aria-pressed', String(option.dataset.uiLanguage === uiLanguage));
  }
}
document.addEventListener('click', (event) => {
  const option = event.target.closest('button[data-ui-language]');
  const selectedPicker = option?.closest('.language-picker');
  for (const picker of document.querySelectorAll('.language-picker[open]')) {
    if (picker === selectedPicker || !picker.contains(event.target)) picker.open = false;
  }
  if (!selectedPicker) return;
  selectedPicker.querySelector('summary').focus({ preventScroll: true });
  const language = option.dataset.uiLanguage;
  if (!canSelectUiLanguage(language) || language === uiLanguage) return;
  uiLanguage = language;
  try { localStorage.setItem(viewerLocaleKey, language); } catch {}
  updateUiShell();
  document.dispatchEvent(new Event('viewer-language-changed'));
  if (!selectedPicker.isConnected)
    document.querySelector('main .language-picker summary')?.focus({ preventScroll: true });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const picker = event.target.closest('.language-picker[open]');
  if (!picker) return;
  event.preventDefault();
  picker.open = false;
  picker.querySelector('summary').focus({ preventScroll: true });
});
updateUiShell();
