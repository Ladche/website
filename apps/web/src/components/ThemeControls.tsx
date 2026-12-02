"use client";

import { useId } from "react";
import type { Mode, Profile } from "./theme";

export function WoodlandThemeControl({
  mode,
  profile,
  groupLabel,
  modeLabel,
  profileLabel,
  onToggleMode,
  onCycleProfile,
}: {
  mode: Mode;
  profile: Profile;
  groupLabel: string;
  modeLabel: string;
  profileLabel: string;
  onToggleMode: () => void;
  onCycleProfile: () => void;
}) {
  const skyGradId = useId();

  return (
    <div
      className="woodland-scene"
      role="group"
      aria-label={groupLabel}
      data-mode={mode}
      data-profile={profile}
    >
      <svg aria-hidden="true" className="woodland-svg" viewBox="0 0 124 44" fill="none">
        <defs>
          <linearGradient id={skyGradId} x1="0" y1="0" x2="124" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" className="sky-stop-start" />
            <stop offset="100%" className="sky-stop-end" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="124" height="44" fill={`url(#${skyGradId})`} />
        <path className="scene-distant-hill" d="M0 37 Q26 32.5 56 36 T124 35.5 L124 44 L0 44 Z" />
        <path className="scene-ground" d="M0 39 Q62 36.5 124 39 L124 44 L0 44 Z" />

        <g className="sky-celestial">
          {mode === "dark" ? (
            <>
              <circle className="moon-halo" cx="22" cy="18" r="11" />
              <path
                className="moon-body"
                d="M27.8 22.3A7.8 7.8 0 0 1 17.7 12.2a6.6 6.6 0 1 0 10.1 10.1Z"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle className="moon-star" cx="10.5" cy="9.5" r="1" />
              <circle className="moon-star" cx="32.5" cy="8.8" r="0.9" />
              <circle className="moon-star" cx="12.5" cy="25.5" r="0.7" />
            </>
          ) : (
            <>
              <circle className="sun-halo" cx="22" cy="18" r="12" />
              <circle className="sun-core" cx="22" cy="18" r="4.6" strokeWidth="1.6" />
              <path
                className="sun-rays"
                d="M22 9.2v2.1M22 24.7v2.1M15.8 11.8l1.5 1.5M26.7 22.7l1.5 1.5M13.2 18h2.1M28.7 18h2.1M15.8 24.2l1.5-1.5M26.7 13.3l1.5-1.5"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </>
          )}
        </g>

        <svg x="40" y="0" width="84" height="44" viewBox="0 0 80 44" overflow="hidden">
          <g className="scene-camera">
            <g className="scene-part scene-forest">
              <ellipse className="scene-halo" cx="25" cy="22" rx="18" ry="15" />
              <rect className="forest-trunk" x="11" y="29" width="2" height="10" rx="0.5" />
              <path className="forest-canopy-secondary" d="M12 14 L17.5 22 H14 L18.5 29 H5.5 L10 22 H6.5 Z" />
              <rect className="forest-trunk" x="26" y="28.5" width="4.5" height="11" rx="0.8" />
              <path
                className="forest-canopy-primary"
                d="M28 5 L37 13.5 H32.5 L40.5 21 H34.5 L42.5 28.5 H13.5 L21.5 21 H15.5 L23.5 13.5 H19 Z"
              />
              <path
                className="forest-canopy-highlight"
                d="M28 5 L32.5 13.5 H30 L34.5 21 H31 L36 28.5 H28 Z"
              />
            </g>

            <g className="scene-part scene-amber">
              <circle className="scene-halo" cx="38.5" cy="29.5" r="7.5" />
              <path
                className="amber-gem"
                d="M38.5 22.5 C40.7 25.6 43 28.2 43 30.8 A4.5 4.5 0 1 1 34 30.8 C34 28.2 36.3 25.6 38.5 22.5 Z"
              />
              <path className="amber-facet" d="M38.2 24.8 L40.5 29.6 L38 32.8 L36 29.5 Z" />
              <circle className="amber-glint" cx="37.2" cy="28.2" r="1.15" />
            </g>

            <g className="scene-part scene-lavender">
              <ellipse className="scene-halo" cx="62" cy="28" rx="13" ry="11" />
              <path
                className="lavender-stem"
                d="M56 38.5 Q62 34 68 38.5 M61.5 38 Q57.5 30 53 22.5 M62 38 L62.5 18.5 M62.5 38 Q66.5 30 71 23"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <g className="lavender-bloom">
                <ellipse cx="62.5" cy="17.8" rx="1.5" ry="2" />
                <ellipse cx="60.8" cy="20.8" rx="1.4" ry="1.8" transform="rotate(-18 60.8 20.8)" />
                <ellipse cx="64.2" cy="20.8" rx="1.4" ry="1.8" transform="rotate(18 64.2 20.8)" />
                <ellipse cx="60.6" cy="24.3" rx="1.45" ry="1.8" transform="rotate(-20 60.6 24.3)" />
                <ellipse cx="64.3" cy="24.3" rx="1.45" ry="1.8" transform="rotate(20 64.3 24.3)" />
                <ellipse cx="60.8" cy="27.8" rx="1.3" ry="1.6" transform="rotate(-15 60.8 27.8)" />
                <ellipse cx="64.0" cy="27.8" rx="1.3" ry="1.6" transform="rotate(15 64.0 27.8)" />

                <ellipse cx="52.7" cy="22.1" rx="1.35" ry="1.8" transform="rotate(-22 52.7 22.1)" />
                <ellipse cx="52.6" cy="25.4" rx="1.3" ry="1.7" transform="rotate(-35 52.6 25.4)" />
                <ellipse cx="55.7" cy="24.4" rx="1.25" ry="1.6" transform="rotate(-5 55.7 24.4)" />
                <ellipse cx="54.2" cy="28.2" rx="1.3" ry="1.6" transform="rotate(-32 54.2 28.2)" />
                <ellipse cx="57.2" cy="27.2" rx="1.2" ry="1.5" transform="rotate(-5 57.2 27.2)" />

                <ellipse cx="71.3" cy="22.6" rx="1.35" ry="1.8" transform="rotate(22 71.3 22.6)" />
                <ellipse cx="71.4" cy="25.9" rx="1.3" ry="1.7" transform="rotate(35 71.4 25.9)" />
                <ellipse cx="68.3" cy="24.9" rx="1.25" ry="1.6" transform="rotate(5 68.3 24.9)" />
                <ellipse cx="69.8" cy="28.6" rx="1.3" ry="1.6" transform="rotate(32 69.8 28.6)" />
                <ellipse cx="66.8" cy="27.6" rx="1.2" ry="1.5" transform="rotate(5 66.8 27.6)" />
              </g>
              <g className="lavender-tip">
                <circle cx="62.5" cy="17.2" r="0.8" />
                <circle cx="52.5" cy="21.6" r="0.7" />
                <circle cx="71.5" cy="22.1" r="0.7" />
              </g>
            </g>
          </g>
        </svg>
      </svg>

      <button
        type="button"
        className="woodland-hit mode-toggle"
        data-mode={mode}
        aria-label={modeLabel}
        title={modeLabel}
        onClick={onToggleMode}
      />
      <button
        type="button"
        className="woodland-hit profile-scene-toggle"
        data-profile={profile}
        aria-label={profileLabel}
        title={profileLabel}
        onClick={onCycleProfile}
      />
    </div>
  );
}
