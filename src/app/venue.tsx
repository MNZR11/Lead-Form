import Image from "next/image";

/** The game photo with the three facts as chips along its bottom edge. */
export function Venue() {
  return (
    <figure className="venue">
      <div className="vimg">
        <Image
          src="/img/pitch.webp"
          alt="An evening game on a floodlit five-a-side pitch"
          fill
          sizes="(max-width: 480px) 100vw, 440px"
          preload
        />
      </div>
      <ul className="facts">
        <li>10 min from JVC</li>
        <li>8:30 PM</li>
        <li>AED 50 per game</li>
      </ul>
    </figure>
  );
}
