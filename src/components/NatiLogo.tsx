interface NatiLogoProps {
  inverted?: boolean;
}

export function NatiLogo({ inverted = false }: NatiLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="36"
          height="36"
          rx="10"
          fill={inverted ? '#D95D1E' : '#231710'}
        />
        <path
          d="M18 7.5C15.8 7.5 14.3 9.1 14.3 11C14.3 12.6 15.1 13.7 15.1 15.2C15.1 16.5 13.5 17.8 11.9 19.6C10.5 21.1 10.2 23.6 11.5 25.5C12.9 27.6 15.4 28.5 18 28.5C20.6 28.5 23.1 27.6 24.5 25.5C25.8 23.6 25.5 21.1 24.1 19.6C22.5 17.8 20.9 16.5 20.9 15.2C20.9 13.7 21.7 12.6 21.7 11C21.7 9.1 20.2 7.5 18 7.5Z"
          fill={inverted ? '#FAF8F5' : '#FAF8F5'}
        />
        <path
          d="M18 17.2C16.9 18.8 16.4 20.7 16.8 22.8C17.1 24.4 17.8 25.6 18 26.2C18.2 25.6 18.9 24.4 19.2 22.8C19.6 20.7 19.1 18.8 18 17.2Z"
          fill={inverted ? '#231710' : '#D95D1E'}
        />
      </svg>
      <span
        className={`font-display text-xl font-bold tracking-tight ${
          inverted ? 'text-[#FAF8F5]' : 'text-[#231710]'
        }`}
      >
        Nati Cafe
      </span>
    </span>
  );
}
