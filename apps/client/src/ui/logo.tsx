import emblem from '../assets/emblem.png';
import logo from '../assets/logo.png';

// The supplied logo, cut out of its picture by scripts/brand.mjs. It belongs on charcoal and is only ever scaled evenly.
/** Emblem and name together, as supplied. */
export const Logo = ({ width = 200, className = '' }: { width?: number; className?: string }) => <img src={logo} width={width} height={Math.round((width * 776) / 977)} alt="YEK! Arena" draggable={false} className={`h-auto max-w-full ${className}`} />;
/** The emblem alone, for places where the name is already written. */
export const Emblem = ({ size = 40, className = '' }: { size?: number; className?: string }) => <img src={emblem} width={Math.round((size * 498) / 562)} height={size} alt="" draggable={false} className={className} />;
