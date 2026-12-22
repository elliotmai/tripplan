import { useId } from 'react'
import { WarningCircle } from '@phosphor-icons/react'
import { personColor, initialOf } from './people'

export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div className="hx-fld">
      {label && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && !error && <p className="hx-why">{hint}</p>}
      {error && <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />{error}</p>}
    </div>
  )
}

export function TextField({ label, hint, error, area = false, ...rest }) {
  const id = useId()
  const Tag = area ? 'textarea' : 'input'
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <Tag id={id} className={error ? 'hx-bad' : ''} aria-invalid={error ? true : undefined} {...rest} />
    </Field>
  )
}

// Single or multi choice. options: [{ value, label, icon }]. value: scalar, or array when multi.
export function Chips({ label, options, value, onChange, multi = false, hint, error }) {
  const id = useId()
  const on = v => (multi ? (value || []).includes(v) : value === v)
  function pick(v) {
    if (!multi) return onChange(v)
    const cur = value || []
    onChange(cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v])
  }
  return (
    <div className="hx-fld" role="group" aria-labelledby={label ? id : undefined}>
      {label && <span id={id} style={{ display: 'block', fontWeight: 700 }}>{label}</span>}
      <div className="hx-chips">
        {options.map(o => (
          <button key={o.value} type="button" aria-pressed={on(o.value)} onClick={() => pick(o.value)}>
            {o.icon}{o.label}
          </button>
        ))}
      </div>
      {hint && !error && <p className="hx-why">{hint}</p>}
      {error && <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />{error}</p>}
    </div>
  )
}

export function Switch({ checked, onChange, label, desc }) {
  return (
    <button type="button" className="hx-sw" role="switch" aria-checked={!!checked} onClick={() => onChange(!checked)}>
      <span><b>{label}</b>{desc && <span className="hx-d">{desc}</span>}</span>
      <span className="hx-knob" />
    </button>
  )
}

export function Seg({ label, options, value, onChange }) {
  return (
    <div className="hx-seg" role="tablist" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  )
}

export function Button({ kind = 'pri', size, icon, children, className = '', ...rest }) {
  const k = kind === 'pri' ? 'hx-pri' : kind === 'sec' ? 'hx-sec' : ''
  const s = size === 'big' ? 'hx-big' : size === 'sm' ? 'hx-sm' : ''
  return <button type="button" className={`hx-btn ${k} ${s} ${className}`} {...rest}>{icon}{children}</button>
}

export function PersonDot({ person, size }) {
  return (
    <span className="hx-pdot" title={person?.full_name || ''} aria-hidden="true"
      style={{ background: personColor(person?.id), ...(size ? { width: size, height: size } : null) }}>
      {initialOf(person?.full_name)}
    </span>
  )
}

export function PersonDots({ people, max = 4 }) {
  const shown = (people || []).slice(0, max)
  return (
    <span className="hx-pdots">
      {shown.map(p => <PersonDot key={p.id} person={p} />)}
      {(people || []).length > max && <span className="hx-pdot" style={{ background: '#2a2417', color: '#F4EDDC' }}>+{people.length - max}</span>}
    </span>
  )
}
