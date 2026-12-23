import type { SVGProps } from 'react';

export type ArenaDiscipline = 'soccer' | 'mazebot' | 'sumo';

interface DisciplineEmblemProps extends SVGProps<SVGSVGElement> {
  discipline: ArenaDiscipline;
}

/**
 * Custom crisp geometric emblems for each Erovoutika Virtual Arena discipline:
 * - soccer: Hexagonal soccer ball with seam geometry
 * - mazebot: Labyrinth corridors with ultrasonic sonar pulse & finish beacon
 * - sumo: Circular Tawara Dohyo ring with clashing twin robot steel plows & spark
 */
export function DisciplineEmblem({
  discipline,
  className = 'h-5 w-5',
  ...rest
}: DisciplineEmblemProps) {
  if (discipline === 'soccer') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        {...rest}
      >
        <circle cx="12" cy="12" r="9.5" />
        <polygon points="12,7.4 16.1,10.4 14.5,15.2 9.5,15.2 7.9,10.4" fill="currentColor" fillOpacity="0.22" />
        <path d="M12 7.4V2.7" />
        <path d="M16.1 10.4l4.6-1.5" />
        <path d="M14.5 15.2l2.9 4.1" />
        <path d="M9.5 15.2l-2.9 4.1" />
        <path d="M7.9 10.4L3.3 8.9" />
      </svg>
    );
  }

  if (discipline === 'mazebot') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        {...rest}
      >
        {/* Outer labyrinth chamber with entrance & exit */}
        <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H14" />
        <path d="M18.5 4A1.5 1.5 0 0 1 20 5.5V15" />
        <path d="M20 18.5A1.5 1.5 0 0 1 18.5 20H5.5A1.5 1.5 0 0 1 4 18.5V14" />
        {/* Inner maze walls */}
        <path d="M8.5 4v5.5h5" />
        <path d="M4 13.5h6.5V16" />
        <path d="M15.5 10.5V16H14" />
        {/* Ultrasonic sonar pulse & finish beacon */}
        <circle cx="16.5" cy="7.5" r="1.6" fill="currentColor" stroke="none" />
        <path d="M13.5 7.5a3 3 0 0 1 3-3" strokeOpacity="0.65" />
      </svg>
    );
  }

  // sumo: Circular Tawara Dohyo with twin opposing steel-plow wedges & clash spark
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {/* Outer Tawara Dohyo ring */}
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="12" cy="12" r="7.2" strokeOpacity="0.35" strokeDasharray="2.5 2.5" />
      {/* Left SumoBot wedge */}
      <path d="M5.8 9.2h3.4l1.6 2.8-1.6 2.8H5.8z" fill="currentColor" fillOpacity="0.25" />
      {/* Right SumoBot wedge */}
      <path d="M18.2 9.2h-3.4L13.2 12l1.6 2.8h3.4z" fill="currentColor" fillOpacity="0.25" />
      {/* Center blade-clash spark */}
      <path d="M12 6.8v2.1" />
      <path d="M12 15.1v2.1" />
    </svg>
  );
}
