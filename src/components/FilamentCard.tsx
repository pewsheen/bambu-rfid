import React from 'react'
import { AlertTriangle, Check, Sparkles, Star } from 'lucide-react'
import type { FilamentItem } from '../types'
import type { NozzleSupportLevel } from '../lib/nozzleCompat'
import { SpoolSwatch } from './SpoolSwatch'

import { useI18n } from '../i18n'

interface FilamentCardProps {
  filament: FilamentItem
  selected: boolean
  favorite: boolean
  nozzleSupport?: NozzleSupportLevel | null
  onSelect: () => void
  onToggleFavorite: (e: React.MouseEvent) => void
}

export const FilamentCard: React.FC<FilamentCardProps> = ({
  filament,
  selected,
  favorite,
  nozzleSupport,
  onSelect,
  onToggleFavorite,
}) => {
  const { t } = useI18n()
  const primary = filament.variants[0]
  const uniqueWeights = [...new Set(filament.variants.map((v) => v.weightGrams))].sort((a, b) => b - a)
  const totalUids = filament.variants.reduce((sum, v) => sum + v.uids.length, 0)

  return (
    <div
      role="button"
      tabIndex={0}
      id={`filament-card-${filament.id}`}
      className={`filament-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
    >
      <div className="card-top">
        <SpoolSwatch
          colors={primary.colors}
          alpha={primary.alpha}
          size={46}
          label={`${filament.subtype} ${filament.colorName}`}
        />
        <div className="card-top-right">
          {nozzleSupport && nozzleSupport !== 'incompatible' && (
            <span className={`nozzle-fit-pill ${nozzleSupport}`}>
              {nozzleSupport === 'recommended' ? (
                <Sparkles size={11} />
              ) : nozzleSupport === 'compatible' ? (
                <Check size={11} />
              ) : (
                <AlertTriangle size={11} />
              )}
              <span>
                {nozzleSupport === 'recommended'
                  ? t.nozzle.levelRecommended
                  : nozzleSupport === 'compatible'
                    ? t.nozzle.levelCompatible
                    : t.nozzle.levelNotRecommended}
              </span>
            </span>
          )}
          <button
            type="button"
            className={`fav-btn ${favorite ? 'active' : ''}`}
            aria-label={favorite ? t.card.favRemove(filament.colorName) : t.card.favAdd(filament.colorName)}
            onClick={onToggleFavorite}
          >
            <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>

      <div className="card-body">
        <div className="card-subtype">{filament.subtype}</div>
        <div className="card-title">{filament.colorName}</div>
      </div>

      <div className="card-footer">
        <span className="card-hex mono">{primary.colorHex}</span>
        <div className="card-badges">
          {uniqueWeights.length > 0 && (
            <span className="mini-badge">
              {uniqueWeights[0] === 1000 ? '1kg' : `${uniqueWeights[0]}g`}
              {uniqueWeights.length > 1 ? '+' : ''}
            </span>
          )}
          {totalUids > 1 && <span className="mini-badge emerald">{t.card.uidsCount(totalUids)}</span>}
        </div>
      </div>
    </div>
  )
}
