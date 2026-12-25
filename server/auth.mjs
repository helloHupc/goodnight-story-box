import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { check } from './library.mjs'

const lifetime = 12 * 60 * 60 * 1000
const hash = (password,salt) => scryptSync(password,salt,64,{ N: 32768, maxmem: 64*1024*1024 })

function isSecureRequest(req) {
  const pub = process.env.PUBLIC_ORIGIN
  if (pub && pub.startsWith('https://')) return true
  return req.headers['x-forwarded-proto'] === 'https'
}

export function authentication(db) {
  const sessions = new Map()
  let attempts = []
  const account = () => db.prepare('SELECT * FROM admin WHERE id=1').get()
  function identify(req) {
    const token = /(?:^|;\s*)wanan_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
    const current = account()
    const session = sessions.get(token)
    const loggedIn = !!current && session?.salt === current.salt && session.until > Date.now()
    return { setup: !current, username: loggedIn ? current.username : null, token }
  }
  function enter(action, body, req, res) {
    const { username, password, oldPassword } = body
    const current = account()
    if (action === 'logout') {
      sessions.delete(identify(req).token)
      const sec = isSecureRequest(req) ? '; Secure' : ''
      res.setHeader('Set-Cookie', 'wanan_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0' + sec)
      return
    }
    check(typeof username === 'string' && username.trim() && username.length <= 40, '账号长度为 1 至 40 个字符')
    check(typeof password === 'string' && password.length <= 256, '请填写密码，最多 256 个字符')
    if (action === 'setup') check(!current, '已设置管理员，请直接登录', 409)
    if (action === 'change') check(identify(req).username, '请重新登录', 401)
    if (action !== 'setup') {
      attempts = attempts.filter(t => t > Date.now() - 60000)
      check(attempts.length < 8, '连续尝试次数过多，请稍后再试。', 429)
      const attempt = action === 'login' ? password : oldPassword
      if (!current || typeof attempt !== 'string' || attempt.length > 256 ||
          !timingSafeEqual(hash(attempt, current.salt), current.hash) ||
          (action === 'login' && username.trim() !== current.username)) {
        attempts.push(Date.now())
        check(false, '账号或密码不正确', 401)
      }
      attempts = []
    }
    if (action !== 'login') {
      check(password.trim().length >= 10, '密码至少需要 10 个字符')
      const salt = randomBytes(24).toString('hex')
      const sql = action === 'setup' ? 'INSERT INTO admin(username,salt,hash,id) VALUES(?,?,?,1)'
        : 'UPDATE admin SET username=?,salt=?,hash=? WHERE id=1'
      db.prepare(sql).run(username.trim(), salt, hash(password,salt))
      sessions.clear()
    }
    for (const [key, session] of sessions) if (session.until <= Date.now()) sessions.delete(key)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, { salt: account().salt, until: Date.now() + lifetime })
    const sec = isSecureRequest(req) ? '; Secure' : ''
    res.setHeader('Set-Cookie','wanan_session=' + token + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=' + lifetime/1000 + sec)
  }
  return { identify, enter }
}
