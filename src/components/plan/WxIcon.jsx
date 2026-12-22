import { Sun, CloudSun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudFog } from '@phosphor-icons/react'

export default function WxIcon({ code, className = 'hx-ic' }) {
  const C = code <= 1 ? Sun : code === 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog
    : code <= 67 || (code >= 80 && code <= 82) ? CloudRain : code <= 77 || (code >= 85 && code <= 86) ? CloudSnow : CloudLightning
  return <C className={className} weight="bold" />
}
