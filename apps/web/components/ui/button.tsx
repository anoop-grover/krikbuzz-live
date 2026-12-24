import type { ComponentProps } from 'react';

const STYLES = {
  solid: 'bg-chalk text-night hover:bg-white',
  outline: 'border border-rail text-chalk hover:border-dim',
};

export const buttonClass = (variant: keyof typeof STYLES = 'solid') =>
  `focus-ring inline-flex min-h-11 items-center justify-center rounded-md px-5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${STYLES[variant]}`;

export function Button({
  variant,
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof STYLES }) {
  return <button type="button" {...props} className={`${buttonClass(variant)} ${className}`} />;
}
