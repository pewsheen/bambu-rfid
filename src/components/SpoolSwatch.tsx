import React from 'react'

interface SpoolSwatchProps {
  colors: string[]
  alpha?: number
  size?: number
  label?: string
}

function hexToRgbaCss(hex: string, alpha = 255): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2) || '80', 16)
  const g = parseInt(clean.slice(2, 4) || '80', 16)
  const b = parseInt(clean.slice(4, 6) || '80', 16)
  const a = Math.max(0, Math.min(255, alpha)) / 255
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`
}

export const SpoolSwatch: React.FC<SpoolSwatchProps> = ({
  colors,
  alpha = 255,
  size = 44,
  label,
}) => {
  const safeColors = colors.length > 0 ? colors : ['#888888']
  const background =
    safeColors.length >= 2
      ? `linear-gradient(135deg, ${hexToRgbaCss(safeColors[0], alpha)} 0%, ${hexToRgbaCss(safeColors[0], alpha)} 48%, ${hexToRgbaCss(safeColors[1], alpha)} 52%, ${hexToRgbaCss(safeColors[1], alpha)} 100%)`
      : hexToRgbaCss(safeColors[0], alpha)

  return (
    <div
      className="spool-swatch"
      style={{ width: size, height: size }}
      aria-label={label ? `${label} filament color` : undefined}
      role={label ? 'img' : undefined}
    >
      <div className="spool-fill" style={{ background }} />
      <div className="spool-grooves" />
      <div className="spool-shine" />
      <div className="spool-hub" />
    </div>
  )
}
