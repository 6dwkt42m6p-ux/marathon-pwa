// Inhalt: Haupt- und Zweitknopf.

import type { ButtonHTMLAttributes } from 'react'

export default function Knopf({ zweit, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { zweit?: boolean }) {
  return <button type="button" className={`${zweit ? 'mc-btn2' : 'mc-btn'} ${className}`} {...rest} />
}
