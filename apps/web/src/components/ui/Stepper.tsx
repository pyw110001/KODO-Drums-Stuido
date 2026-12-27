import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface StepItem {
  id: string;
  title: string;
  subtitle?: string;
}

interface StepperProps {
  steps: StepItem[];
  currentIndex: number;
  onStepClick?: (index: number) => void;
  className?: string;
}

/**
 * Clean dark 3-step progress indicator for Import Wizard.
 */
export const Stepper: React.FC<StepperProps> = ({
  steps,
  currentIndex,
  onStepClick,
  className,
}) => {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      {steps.map((step, index) => {
        const completed = index < currentIndex;
        const active = index === currentIndex;
        const clickable = onStepClick && index < currentIndex;

        return (
          <React.Fragment key={step.id}>
            <button
              type="button"
              aria-label={step.title}
              aria-current={active ? 'step' : undefined}
              disabled={!clickable}
              onClick={() => clickable && onStepClick(index)}
              className={cn(
                'flex items-center gap-3 text-left transition-opacity',
                clickable ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
              )}
            >
              <div
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-mono-num font-semibold transition-all duration-300',
                  completed && 'border-transparent text-black',
                  active && 'border-white/30 bg-white/[0.08] text-white',
                  !completed && !active && 'border-white/[0.1] bg-[#0C0C10] text-[#7A7A86]'
                )}
                style={
                  completed
                    ? {
                        background: 'var(--accent)',
                        boxShadow: '0 0 18px -4px var(--accent)',
                      }
                    : active
                      ? {
                          borderColor: 'var(--accent)',
                          boxShadow: '0 0 20px -6px var(--accent)',
                        }
                      : undefined
                }
              >
                {completed ? <Check className="h-4 w-4 stroke-[2.5]" /> : `0${index + 1}`}
              </div>

              <div className={cn('min-w-0', !active && 'hidden sm:block')}>
                <div
                  className={cn(
                    'text-xs font-medium tracking-wide transition-colors',
                    active || completed ? 'text-[#F4F4F6]' : 'text-[#7A7A86]'
                  )}
                >
                  {step.title}
                </div>
                {step.subtitle && (
                  <div className="hidden sm:block text-[10px] text-[#6E6E7C] truncate">{step.subtitle}</div>
                )}
              </div>
            </button>

            {index < steps.length - 1 && (
              <div className="relative h-[1px] flex-1 bg-white/[0.08] overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-500"
                  style={{
                    width: index < currentIndex ? '100%' : '0%',
                    background: 'var(--accent)',
                    boxShadow: '0 0 10px var(--accent)',
                  }}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
