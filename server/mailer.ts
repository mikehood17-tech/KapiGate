import net from 'node:net'
import tls from 'node:tls'

type Waiter = { resolve: (line: string) => void; reject: (err: Error) => void }

class SmtpReader {
  private lines: string[] = []
  private waiters: Waiter[] = []
  private failure: Error | null = null
  private buffer = ''

  constructor(socket: net.Socket) {
    socket.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8')
      let index: number
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index).replace(/\r$/, '')
        this.buffer = this.buffer.slice(index + 1)
        const waiter = this.waiters.shift()
        if (waiter) waiter.resolve(line)
        else this.lines.push(line)
      }
    })
    socket.on('error', (error: Error) => this.fail(error))
    socket.on('close', () => this.fail(new Error('SMTP connection closed')))
  }

  private fail(error: Error) {
    if (!this.failure) this.failure = error
    for (const waiter of this.waiters.splice(0)) waiter.reject(this.failure)
  }

  private nextLine(): Promise<string> {
    const line = this.lines.shift()
    if (line !== undefined) return Promise.resolve(line)
    if (this.failure) return Promise.reject(this.failure)
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }))
  }

  async readResponse(): Promise<{ code: number; text: string }> {
    const collected: string[] = []
    for (;;) {
      const line = await this.nextLine()
      collected.push(line)
      if (/^\d{3} /.test(line)) {
        return { code: Number(line.slice(0, 3)), text: collected.join('\n') }
      }
    }
  }
}

type SmtpSession = { socket: net.Socket; reader: SmtpReader }

function smtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || ''
  const port = Number(process.env.SMTP_PORT?.trim() || 587)
  const secureRaw = process.env.SMTP_SECURE?.trim().toLowerCase()
  const secure = secureRaw ? secureRaw === 'true' || secureRaw === '1' : port === 465
  const user = process.env.SMTP_USER?.trim() || ''
  const pass = process.env.SMTP_PASS?.trim() || ''
  const from = process.env.SMTP_FROM?.trim() || user
  return { host, port, secure, user, pass, from }
}

export function mailConfigured() {
  const config = smtpConfig()
  return Boolean(config.host && config.from)
}

function connectSmtp(host: string, port: number, secure: boolean): Promise<SmtpSession> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => reject(error)
    const socket = secure
      ? tls.connect({ host, port, servername: host }, () => {
          socket.off('error', onError)
          resolve({ socket, reader: new SmtpReader(socket) })
        })
      : net.connect({ host, port }, () => {
          socket.off('error', onError)
          resolve({ socket, reader: new SmtpReader(socket) })
        })
    socket.once('error', onError)
  })
}

async function expect(
  reader: SmtpReader,
  socket: net.Socket,
  expected: number[],
  command: string,
): Promise<{ code: number; text: string }> {
  if (command) socket.write(`${command}\r\n`)
  const response = await reader.readResponse()
  if (!expected.includes(response.code)) {
    throw new Error(`SMTP error after "${command.split(' ')[0] || 'greeting'}": ${response.text}`)
  }
  return response
}

export async function sendMail(message: { to: string; subject: string; text: string }): Promise<void> {
  const config = smtpConfig()
  if (!config.host || !config.from) throw new Error('SMTP is not configured')

  let { socket, reader } = await connectSmtp(config.host, config.port, config.secure)
  const heloName = (process.env.SMTP_HELO?.trim() || 'localhost').replace(/[^A-Za-z0-9.-]/g, '') || 'localhost'

  try {
    await expect(reader, socket, [220], '')
    await expect(reader, socket, [250], `EHLO ${heloName}`)

    if (!config.secure && process.env.SMTP_STARTTLS?.trim().toLowerCase() !== 'false') {
      const starttls = await expect(reader, socket, [220], 'STARTTLS')
      void starttls
      socket.removeAllListeners('data')
      socket.removeAllListeners('close')
      socket.removeAllListeners('error')
      const upgraded = await new Promise<net.Socket>((resolve, reject) => {
        const tlsSocket = tls.connect({ socket, servername: config.host }, () => resolve(tlsSocket))
        tlsSocket.once('error', reject)
      })
      socket = upgraded
      reader = new SmtpReader(socket)
      await expect(reader, socket, [250], `EHLO ${heloName}`)
    }

    if (config.user && config.pass) {
      await expect(reader, socket, [334], 'AUTH LOGIN')
      await expect(reader, socket, [334], Buffer.from(config.user, 'utf8').toString('base64'))
      await expect(reader, socket, [235], Buffer.from(config.pass, 'utf8').toString('base64'))
    }

    await expect(reader, socket, [250], `MAIL FROM:<${config.from}>`)
    await expect(reader, socket, [250, 251], `RCPT TO:<${message.to}>`)
    await expect(reader, socket, [354], 'DATA')

    const encodedSubject = `=?UTF-8?B?${Buffer.from(message.subject, 'utf8').toString('base64')}?=`
    const bodyBase64 = Buffer.from(message.text, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n')
    const data = [
      `From: <${config.from}>`,
      `To: <${message.to}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      bodyBase64,
    ].join('\r\n')
    await expect(reader, socket, [250], `${data}\r\n.`)
    try {
      socket.write('QUIT\r\n')
    } catch {
      // ignore quit failures
    }
  } finally {
    try {
      socket.end()
    } catch {
      // ignore
    }
  }
}
