import React, { Suspense, lazy } from 'react'
import { Loader2 } from 'lucide-react'
import { SpoolSwatch } from './SpoolSwatch'
import { useI18n } from '../i18n'
import type { Spool3DProps, SpoolGuideConfig, SpoolGuideFocusTarget, SpoolGuideViewMode } from './Spool3D'

export type { Spool3DProps, SpoolGuideConfig, SpoolGuideFocusTarget, SpoolGuideViewMode }

const LazySpool3D = lazy(() =>
  import('./Spool3D').then((m) => ({
    default: m.Spool3D,
  })),
)

const Spool3DLoadingShell: React.FC<
  Pick<Spool3DProps, 'colors' | 'alpha' | 'materialLabel' | 'height' | 'fullscreen'>
> = ({ colors, alpha = 255, materialLabel = 'PLA Basic', height = 200, fullscreen = false }) => {
  const { t } = useI18n()
  return (
    <div
      className={`spool3d-stage ${fullscreen ? 'fullscreen' : ''}`}
      style={fullscreen ? undefined : { height }}
    >
      <div className="spool3d-loading-overlay" aria-live="polite">
        <SpoolSwatch
          colors={colors}
          alpha={alpha}
          size={fullscreen ? 84 : Math.max(46, Math.min(height - 76, 72))}
          label={materialLabel}
        />
        <span className="spool3d-loading-pill">
          <Loader2 size={13} className="spinner" />
          <span>{t.spool3d.loading}</span>
        </span>
      </div>
    </div>
  )
}

export const Spool3D: React.FC<Spool3DProps> = (props) => (
  <Suspense
    fallback={
      <Spool3DLoadingShell
        colors={props.colors}
        alpha={props.alpha}
        materialLabel={props.materialLabel}
        height={props.height}
        fullscreen={props.fullscreen}
      />
    }
  >
    <LazySpool3D {...props} />
  </Suspense>
)
