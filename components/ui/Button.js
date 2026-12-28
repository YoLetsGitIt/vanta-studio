'use client';

import { forwardRef } from 'react';

const Button = forwardRef(function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled = false,
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...props
}, ref) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`studio-button studio-button--${variant} studio-button--${size}${fullWidth ? ' studio-button--full' : ''} ${className}`.trim()}
    >
      {loading && <span className="studio-spinner" aria-hidden="true" />}
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  );
});

export const IconButton = forwardRef(function IconButton({
  variant = 'ghost',
  className = '',
  children,
  ...props
}, ref) {
  return (
    <Button {...props} ref={ref} variant={variant} className={`studio-button--icon ${className}`.trim()}>
      <span aria-hidden="true" className="studio-button-icon">{children}</span>
    </Button>
  );
});

// The cross that closes a panel: drawn large in the text colour on a soft round button, so it
// reads as a button at a glance and is easy to hit (44px on touch screens). A studio found
// the old 14px grey ✕ too small on a phone.
export const CloseButton = forwardRef(function CloseButton({ className = '', ...props }, ref) {
  return (
    <button type="button" {...props} ref={ref} className={`studio-close-button ${className}`.trim()}>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M5 5l10 10M15 5L5 15" />
      </svg>
    </button>
  );
});

export default Button;
