import { z } from 'zod'
import { EmbedBuilder } from 'discord.js'
import { basename } from 'node:path'

export const idSchema = z.string().regex(/^\d{1,20}$/, 'Kies een geldig Discord-ID.')
export const upload = z
  .string()
  .regex(/^\/uploads\/[a-f0-9-]{36}\.webp$/)
  .or(z.literal(''))
const image = upload.or(z.string().max(512).url().startsWith('https://'))
export const colorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, 'Kies een kleur of vul een hexcode van zes tekens in.')
export const colorInt = (hex) => Number.parseInt(colorSchema.parse(hex).slice(1), 16)
export const embedSchema = z
  .object({
    title: z.string().max(256).default(''),
    description: z.string().max(4096).default(''),
    color: colorSchema.default('#f4df47'),
    footer: z.string().max(1000).default(''),
    image: image.default(''),
    thumbnail: image.default(''),
  })
  .refine((v) => v.title.trim() || v.description.trim() || v.image, 'Vul een titel, tekst of afbeelding in.')

export function embed(config, values = {}) {
  const format = (s, max) =>
    s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(values, k) ? String(values[k]) : m)).slice(0, max)
  const src = (v) => (v.startsWith('/uploads/') ? 'attachment://' + basename(v) : v)
  const e = new EmbedBuilder().setColor(config.color || '#f4df47')
  if (config.title) e.setTitle(format(config.title, 256))
  if (config.description) e.setDescription(format(config.description, 4096))
  if (config.footer) e.setFooter({ text: format(config.footer, 1000) })
  if (config.image) e.setImage(src(config.image))
  if (config.thumbnail) e.setThumbnail(src(config.thumbnail))
  return e
}
