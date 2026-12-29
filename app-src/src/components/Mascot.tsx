import { useEffect, useRef } from "react";
import type { AvatarDefinition, AvatarMood, AvatarState } from "open-bot-avatar";
import { mountAvatar, type AvatarOptions, type MountedAvatar } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";

/** «brain» from the Open Bot Avatar gallery (MIT, Dominik Scholz) — مسکات مغز پشمالوی نارنجی Jotty */
export const BRAIN: AvatarDefinition = {
  version: 1,
  id: "brain",
  name: "Brain",
  body: {
    path: "M14 50C10 42 14 32 22 30C24 21 34 17 41 21C46 15 56 15 61 20C68 16 78 20 79 28C87 30 91 39 88 47C92 54 89 64 81 66C80 71 76 74 71 73C67 75 64 74 62 72C61 74 61 76 61.5 78C62 81 59 82.5 57 81.5C55.5 80.5 55 78 54 76C53 74 50 72.5 47 72.5C42 74 38 72 36 70C30 73 20 71 18 64C12 62 10 56 14 50Z",
  },
  eyes: { x: 50, y: 45, spacing: 17, scale: 1.15 },
};

export const MASCOT_COLOR = "#f8a01c";

interface Props {
  size?: number;
  state?: AvatarState;
  mood?: AvatarMood;
  follow?: boolean;
  still?: boolean;
  className?: string;
}

export default function Mascot({ size = 120, state = "idle", mood = "neutral", follow = false, still = false, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const avatar = useRef<MountedAvatar | null>(null);

  useEffect(() => {
    const options: AvatarOptions = {
      definition: BRAIN,
      material: fluffy,
      color: MASCOT_COLOR,
      state,
      mood,
      followPointer: follow,
      still,
      label: "",
    };
    if (!el.current) return;
    avatar.current = mountAvatar(el.current, options);
    return () => {
      try {
        avatar.current?.destroy();
      } catch {
        /* ignore */
      }
      avatar.current = null;
    };
    // فقط وقتی اندازه عوض شود دوباره ساخته می‌شود
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  useEffect(() => {
    avatar.current?.update({ state, mood, followPointer: follow });
  }, [state, mood, follow]);

  return (
    <div
      ref={el}
      aria-hidden
      data-mascot-state={state}
      data-mascot-mood={mood}
      className={`shrink-0 ${className || ""}`}
      style={{ width: size, height: size }}
    />
  );
}
