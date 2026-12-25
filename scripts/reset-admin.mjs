import { createInterface } from 'node:readline/promises'
import { openLibrary } from '../server/library.mjs'

const rl = createInterface({ input: process.stdin, output: process.stdout })
try {
  if (await rl.question('清除本机管理员账号并注销所有登录？故事和图片会保留。输入 RESET 确认：') === 'RESET') {
    const db = openLibrary()
    db.exec('DELETE FROM admin')
    db.close()
    console.log('请在本机重新打开 /admin 设置账号。')
  }
} finally { rl.close() }
