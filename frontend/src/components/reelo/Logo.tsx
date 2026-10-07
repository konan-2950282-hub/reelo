// "reel" + orange play-button "o". Proportions mirror RLogo.dc.html.
export function Logo({ size = 32, dark = false }: { size?: number; dark?: boolean }) {
  const px = (v: number) => `${Math.round(v * size * 10) / 10}px`;
  return (
    <span
      aria-label="Reelo"
      className="font-display inline-flex items-center leading-none font-extrabold tracking-[-0.04em]"
      style={{ fontSize: size, color: dark ? '#FFF4EA' : '#1A1714' }}
    >
      <span aria-hidden>reel</span>
      <span
        aria-hidden
        className="bg-brand flex flex-none items-center justify-center rounded-full"
        style={{ width: px(0.73), height: px(0.73), marginLeft: px(0.04), marginTop: px(0.135) }}
      >
        <span
          className="h-0 w-0"
          style={{
            borderLeft: `${px(0.25)} solid #fff`,
            borderTop: `${px(0.154)} solid transparent`,
            borderBottom: `${px(0.154)} solid transparent`,
            marginLeft: px(0.077),
          }}
        />
      </span>
    </span>
  );
}
