import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';
import { Spinner } from './Spinner';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** accent : action principale ; cream : action secondaire pleine ; outline : discrète. */
  variant?: 'accent' | 'cream' | 'outline';
  size?: 'md' | 'lg';
  block?: boolean;
  icon?: ReactNode;
  loading?: boolean;
};

export function Button({
  variant = 'accent',
  size = 'lg',
  block = false,
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: Props) {
  const classes = [styles.button, styles[variant], styles[size], block && styles.block, className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading} {...props}>
      {loading ? <Spinner size={20} /> : icon}
      <span>{children}</span>
    </button>
  );
}
