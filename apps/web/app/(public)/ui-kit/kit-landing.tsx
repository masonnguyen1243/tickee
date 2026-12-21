'use client';

import { LandingCtaBlock } from '../../(landing)/landing-cta-block';
import { LandingHeaderBar } from '../../(landing)/landing-header-bar';
import { LandingHero } from '../../(landing)/landing-hero';
import { LandingStats } from '../../(landing)/landing-stats';
import { KitGroup, KitInert, KitItem } from './kit-frame';

/**
 * Nhóm Landing (DESIGN.md › Components › Landing, Story 12.15-b): khối thật của trang `/`. Header và hero nhân bản nút
 * đổi theme, link "Tickee — Trang chủ" và `h1` của trang nên nằm trong khung `inert`. Lề âm của thanh header và của hero
 * (dưới `md`) bù bằng đệm của khung, `overflow-hidden` cắt phần còn tràn. `tag` nằm ở nhóm Dùng chung theo thứ tự
 * frontmatter.
 */
export function LandingGroup() {
  return (
    <KitGroup title="Landing">
      <KitItem k="landing-header" wide note="LandingHeaderBar (SiteHeader gọn, cao 84): khung inert, không dính đỉnh.">
        <KitInert className="overflow-hidden rounded-xl border border-border px-gutter-mobile md:px-8 [&_[data-slot=landing-header-bar]]:static">
          <LandingHeaderBar />
        </KitInert>
      </KitItem>

      <KitItem k="landing-hero" wide note="LandingHero (h1, CTA theo tài khoản, link tới phần Cách hoạt động): khung inert.">
        <KitInert className="overflow-hidden rounded-2xl px-gutter-mobile md:px-0">
          <LandingHero />
        </KitInert>
      </KitItem>

      <KitItem k="landing-stat" wide note="LandingStats: một khối mực 4 số, mỗi cột hiện dần khi cuộn tới.">
        <LandingStats />
      </KitItem>

      <KitItem k="landing-cta" wide note="LandingCtaBlock: khối chanh cuối trang, nút button-ink cao 60.">
        <LandingCtaBlock />
      </KitItem>
    </KitGroup>
  );
}
