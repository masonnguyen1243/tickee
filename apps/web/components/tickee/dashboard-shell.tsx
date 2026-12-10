"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_RETURN_TO,
  ErrorCode,
  organizationDashboardPath,
  Permission,
  type MembershipList,
} from "@tickee/contracts";
import { ShieldX } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/errors";
import { hasErrorCode } from "@/lib/auth/api";
import { ORGANIZATIONS_PATH } from "@/lib/auth/return-to";
import { loginPathAfter401 } from "@/lib/auth/session-ended";
import {
  fetchMemberships,
  fetchOrganization,
  MEMBERSHIPS_QUERY_KEY,
  organizationQueryKey,
} from "@/lib/organizer/api";
import { membershipExpired } from "@/lib/organizer/event-access-window";
import { unmarkEventLeft, wasEventLeft } from "@/lib/organizer/left-events";
import { activeSection, canAccess } from "@/lib/organizer/nav";
import {
  accessSignature,
  assignedEventOf,
  eventIdOfPath,
  hasDashboardAccess,
  organizationAccessOf,
  type OrganizationAccess,
} from "@/lib/organizer/viewer";
import {
  fetchReviewQueueSummary,
  REVIEW_QUEUE_POLL_MS,
  reviewQueueSummaryQueryKey,
} from "@/lib/reporting/api";
import { cn } from "@/lib/utils";

import { BottomTabBar } from "./bottom-tab-bar";
import { CurrentOrganizationProvider } from "./current-organization";
import { DashboardSidebar } from "./dashboard-sidebar";
import { EmptyState } from "./empty-state";
import { EventAccessRevokedDialog } from "./event-access-revoked-dialog";
import { EventNotFound } from "./event-not-found";
import { OrganizationLiveProvider } from "./organization-live";
import { RemovedFromOrganizationDialog } from "./removed-from-organization-dialog";
import { SiteHeader } from "./site-header";
import { StatusBanner } from "./status-banner";
import { StatusBannerStack } from "./status-banner-stack";

const MAIN_ID = "noi-dung";

/** Link đầu tiên của trang (WCAG 2.4.1): bỏ qua switcher, sidebar và header, tới thẳng `<main>`. Chỉ hiện khi focus. */
function SkipToContent() {
  return (
    <a
      href={`#${MAIN_ID}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:shadow-card"
    >
      Bỏ qua đến nội dung
    </a>
  );
}

/**
 * Vùng nội dung. Có tab bar (< `md`) thì chừa đáy bằng chiều cao tab bar + safe-area + khoảng `section`, để phần
 * cuối trang không bị tab bar che. `banners` (dải `status-banner`) nằm ở đầu `<main>`, trên nội dung trang.
 */
function ContentColumn({
  withTabBar,
  banners,
  children,
}: {
  withTabBar: boolean;
  banners?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col px-gutter-mobile md:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
        <SiteHeader />
        <main
          id={MAIN_ID}
          tabIndex={-1}
          className={cn(
            "flex-1",
            withTabBar
              ? "pb-[calc(var(--spacing-tab-bar-height)+env(safe-area-inset-bottom)+var(--spacing-section))] md:pb-section"
              : "pb-section",
          )}
        >
          {banners}
          {children}
        </main>
      </div>
    </div>
  );
}

function LoadingContent() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-section pt-2"
    >
      <span className="sr-only">Đang tải</span>
      <div
        aria-hidden="true"
        className="h-9 w-2/3 animate-pulse rounded-md bg-muted"
      />
      <div
        aria-hidden="true"
        className="h-32 animate-pulse rounded-lg bg-muted"
      />
    </div>
  );
}

/**
 * Owner mất BTC giữa phiên (Story 10.5-a: người được mời vừa nhận quyền Owner): BTC `orgId` đã tải xong (`loaded`) mà sau
 * đó một request bất kỳ (query hay mutation) nhận `NOT_A_MEMBER` (route cấp BTC) hoặc `EVENT_NOT_FOUND` (`NOT_A_MEMBER`
 * của route một Sự kiện, API client đã đổi mã: Owner cũ đang ở trang Sự kiện). Mã lỗi chỉ là lời nhắc tải lại memberships
 * ngay (không dùng cache); kết luận lấy từ memberships vừa tải: BTC không còn trong `organizations` → `true` (mở
 * `Dialog`). Sự kiện lạ của một BTC mình vẫn là Owner thì BTC còn trong danh sách: không `Dialog`, trang giữ "Không tìm
 * thấy Sự kiện". Không tải lại được memberships: `NOT_A_MEMBER` của route cấp BTC vẫn kết luận là mất BTC (api đã nói
 * thẳng), `EVENT_NOT_FOUND` thì không đoán. Mở BTC lần đầu đã không có quyền thì không tính (giữ `empty-state`). Chỉ áp
 * cho Owner (`loaded` là `false` ở chế độ thành viên: xem `useEventAccessChanges`).
 */
function useRemovedMidSession(orgId: string, loaded: boolean): boolean {
  const queryClient = useQueryClient();
  const [removedFrom, setRemovedFrom] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    let active = true;
    let checking = false;
    /** Lỗi tới trong lúc đang tải lại: tải lại thêm một lần; `true` khi có `NOT_A_MEMBER`. */
    let pending: boolean | null = null;

    /** Tải lại memberships rồi kết luận; trả `true` khi đã kết luận mất BTC. */
    const check = async (notAMember: boolean): Promise<boolean> => {
      let owned: boolean;
      try {
        const list = await queryClient.fetchQuery({
          queryKey: MEMBERSHIPS_QUERY_KEY,
          queryFn: ({ signal }) => fetchMemberships(signal),
          staleTime: 0,
        });
        owned = list.organizations.some((m) => m.organizationId.toLowerCase() === orgId.toLowerCase());
      } catch {
        owned = !notAMember;
      }
      if (owned || !active) return !active;
      setRemovedFrom(orgId);
      return true;
    };
    const run = async (notAMember: boolean) => {
      checking = true;
      let next: boolean | null = notAMember;
      while (next !== null) {
        pending = null;
        const settled = await check(next);
        next = settled ? null : pending;
      }
      checking = false;
    };
    const handle = (error: unknown) => {
      const notAMember = hasErrorCode(error, ErrorCode.NOT_A_MEMBER);
      if (!notAMember && !hasErrorCode(error, ErrorCode.EVENT_NOT_FOUND)) return;
      if (checking) {
        pending = (pending ?? false) || notAMember;
        return;
      }
      void run(notAMember);
    };
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error")
        handle(event.action.error);
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error")
        handle(event.action.error);
    });
    return () => {
      active = false;
      offQueries();
      offMutations();
    };
  }, [loaded, orgId, queryClient]);
  return removedFrom === orgId;
}

/** Toast khi một quyền của thành viên vừa đổi giữa phiên (`id` cố định: nhiều request lỗi cùng lúc chỉ một toast). */
const PERMISSIONS_CHANGED = "Quyền của bạn ở Sự kiện này vừa thay đổi.";
const PERMISSIONS_CHANGED_TOAST_ID = "event-permissions-changed";

/** Thành viên vừa bị thu hồi: quyền ngay trước đó (giữ khung tới khi bấm "Đồng ý") và tên Sự kiện cho `Dialog`. */
type RevokedAccess = {
  orgId: string;
  access: OrganizationAccess;
  eventName: string | null;
  /** Mất quyền vì hết ân hạn (Story 11.4), không phải bị thu hồi: `Dialog` đổi câu. */
  expired: boolean;
};

/**
 * Quyền của Thành viên Sự kiện đổi giữa phiên (Story 10.4): theo dõi mọi request của khung (query hay mutation, mẫu
 * `useRemovedMidSession`). `403 FORBIDDEN_ROLE`, `403 EVENT_ACCESS_REVOKED` hay `403 NOT_A_MEMBER` (route cấp BTC) chỉ là
 * lời nhắc tải lại memberships ngay (không dùng cache); kết luận lấy từ memberships vừa tải, không từ mã lỗi:
 * - BTC này không còn trong memberships → `Dialog` (tên Sự kiện đang mở, hoặc Sự kiện duy nhất trước đó);
 * - Sự kiện đang mở không còn được giao → `Dialog` nêu Sự kiện đó;
 * - Sự kiện đang mở (ngoài trang Sự kiện: ít nhất một Sự kiện) vẫn được giao → không `Dialog`; tập quyền đổi thì toast
 *   "Quyền của bạn ở Sự kiện này vừa thay đổi." (bị thu hồi ở Sự kiện khác cùng BTC, hay thu hồi rồi khôi phục, không
 *   khóa trang đang dùng);
 * - không tải lại được sau lỗi thu hồi → `Dialog` với câu chung (không nêu tên Sự kiện).
 * Story 11.4: `403 EVENT_ACCESS_EXPIRED` cũng là lời nhắc tải lại. Sự kiện mất khỏi memberships vì hết hạn (mọi quyền
 * của membership trước đó đã tới mốc hết của nó, `membershipExpired`; người chỉ Soát vé: ở mốc kết thúc) → `Dialog`
 * "Quyền của bạn ở Sự kiện {tên} đã hết hạn."; còn quyền khác → chỉ tải lại điều hướng như khi quyền bị sửa.
 * Lỗi tới trong lúc đang tải lại không bị bỏ: tải lại thêm một lần sau khi lần đang chạy xong. Không làm gì khi `access`
 * không phải của thành viên (Owner có luồng riêng). Sự kiện mất đi vì chính người xem vừa "Rời Sự kiện" (Story 10.5-b,
 * `wasEventLeft`) không bật `Dialog`: lệnh rời tự báo toast và về trang đích.
 */
function useEventAccessChanges(
  orgId: string,
  access: OrganizationAccess | null,
  pathname: string,
): RevokedAccess | null {
  const queryClient = useQueryClient();
  const [revoked, setRevoked] = useState<RevokedAccess | null>(null);
  const member = access?.viewer === "member";
  const accessRef = useRef(access);
  accessRef.current = access;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    if (!member) return;
    let active = true;
    let reloading = false;
    /** Lỗi tới trong lúc đang tải lại: tải lại thêm một lần; `true` khi có lỗi loại thu hồi. */
    let pending: boolean | null = null;
    /** Đã nhận `403 EVENT_ACCESS_EXPIRED` từ lần tải lại trước (Story 11.4): Sự kiện mất đi là do hết hạn. */
    let expiredSeen = false;

    /** Tải lại memberships rồi kết luận; trả `true` khi đã mở `Dialog` (không cần tải lại nữa). */
    const reload = async (wasRevoked: boolean): Promise<boolean> => {
      const before = accessRef.current;
      if (!before || before.viewer !== "member") return true;
      let after: OrganizationAccess | null;
      try {
        const list = await queryClient.fetchQuery({
          queryKey: MEMBERSHIPS_QUERY_KEY,
          queryFn: ({ signal }) => fetchMemberships(signal),
          staleTime: 0,
        });
        after = organizationAccessOf(list, orgId);
      } catch {
        // Không tải lại được: giữ quyền đang có; lỗi loại thu hồi thì vẫn báo, không đoán tên Sự kiện.
        if (!wasRevoked || !active) return false;
        setRevoked({ orgId, access: before, eventName: null, expired: false });
        return true;
      }
      if (!active) return true;
      const onPage = eventIdOfPath(orgId, pathnameRef.current);
      const open = onPage ? assignedEventOf(before, onPage) : undefined;
      if (after === null) {
        // Mọi Sự kiện vừa mất đều do tự rời: không phải bị thu hồi.
        if (before.events.length > 0 && before.events.every((event) => wasEventLeft(event.eventId))) return true;
        const only = before.events.length === 1 ? before.events[0] : undefined;
        const lost = open ?? only;
        setRevoked({
          orgId,
          access: before,
          eventName: lost?.eventName ?? null,
          expired: expiredSeen || membershipExpired(lost),
        });
        return true;
      }
      if (open && !assignedEventOf(after, open.eventId)) {
        if (wasEventLeft(open.eventId)) return true;
        setRevoked({ orgId, access: before, eventName: open.eventName, expired: expiredSeen || membershipExpired(open) });
        return true;
      }
      expiredSeen = false;
      if (accessSignature(after) !== accessSignature(before)) {
        toast.info(PERMISSIONS_CHANGED, { id: PERMISSIONS_CHANGED_TOAST_ID });
      }
      return false;
    };
    const run = async (wasRevoked: boolean) => {
      reloading = true;
      let next: boolean | null = wasRevoked;
      while (next !== null) {
        pending = null;
        const settled = await reload(next);
        next = settled ? null : pending;
      }
      reloading = false;
    };
    const handle = (error: unknown) => {
      if (hasErrorCode(error, ErrorCode.EVENT_ACCESS_EXPIRED)) expiredSeen = true;
      const wasRevoked =
        hasErrorCode(error, ErrorCode.EVENT_ACCESS_REVOKED) ||
        hasErrorCode(error, ErrorCode.NOT_A_MEMBER);
      if (
        !wasRevoked &&
        !hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE) &&
        !hasErrorCode(error, ErrorCode.EVENT_ACCESS_EXPIRED)
      )
        return;
      if (reloading) {
        pending = (pending ?? false) || wasRevoked;
        return;
      }
      void run(wasRevoked);
    };
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error")
        handle(event.action.error);
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error")
        handle(event.action.error);
    });
    return () => {
      active = false;
      offQueries();
      offMutations();
    };
  }, [member, orgId, queryClient]);

  return revoked?.orgId === orgId ? revoked : null;
}

/**
 * Người xem vừa tự "Rời Sự kiện" (Story 10.5-b) và khung này sắp bị thay bằng trang đích `/btc`: Sự kiện đang mở trên
 * trang, hoặc mọi Sự kiện họ từng được giao ở BTC này trong lần mount này, vừa được đánh dấu tự rời (`wasEventLeft`) và
 * không còn trong memberships. Khi đó khung chỉ hiện trạng thái đang tải: không gọi `GET /v1/orgs/:orgId` (api sẽ trả
 * `403`), không nháy "Không tìm thấy Sự kiện" trước khi chuyển trang. Chỉ xét Sự kiện đã thấy được giao trong lần mount
 * này, nên mở lại URL của Sự kiện đã rời về sau vẫn ra màn không có quyền như thường. Memberships lại có một Sự kiện đã
 * đánh dấu (Owner vừa "Khôi phục") thì gỡ dấu. Khung còn ở trạng thái này quá `DEPARTING_FALLBACK_MS` thì tải thẳng `/btc`.
 */
const DEPARTING_FALLBACK_MS = 5_000;

function useDepartingAfterLeave(
  orgId: string,
  memberships: MembershipList | undefined,
  memberAccess: OrganizationAccess | null,
  pathname: string,
): boolean {
  const [seen, setSeen] = useState<{ orgId: string; eventIds: readonly string[] }>({ orgId, eventIds: [] });
  const assigned = memberAccess?.events.map((event) => event.eventId.toLowerCase()) ?? [];
  const known = seen.orgId === orgId ? seen.eventIds : [];
  const merged = [...new Set([...known, ...assigned])];
  // Chỉnh state lúc render (không cần effect): danh sách chỉ lớn dần trong một BTC.
  if (seen.orgId !== orgId || merged.length !== known.length) setSeen({ orgId, eventIds: merged });

  useEffect(() => {
    for (const event of memberships?.events ?? []) unmarkEventLeft(event.eventId);
  }, [memberships]);

  const stillAssigned = (eventId: string) => assigned.includes(eventId);
  const leftNow = (eventId: string) => wasEventLeft(eventId) && !stillAssigned(eventId);
  const open = eventIdOfPath(orgId, pathname)?.toLowerCase() ?? null;
  const departing =
    (open !== null && merged.includes(open) && leftNow(open)) ||
    (memberAccess === null && merged.length > 0 && merged.every(leftNow));

  // Lệnh rời tự chuyển về `/btc`. Nếu sau vài giây khung vẫn còn (chuyển trang không tới nơi), tải thẳng trang đích thay
  // vì để người dùng kẹt ở trạng thái đang tải.
  useEffect(() => {
    if (!departing) return;
    const timer = window.setTimeout(() => window.location.assign(ORGANIZATIONS_PATH), DEPARTING_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [departing]);
  return departing;
}

/**
 * Số mục Cần xử lý `open` của BTC cho badge ở sidebar và tab bar (Story 4.3). Chỉ tải khi người xem có
 * `review_queue.handle` (Owner, hoặc thành viên có quyền đó ở ít nhất một Sự kiện của BTC; api đếm cùng phạm vi).
 * Tải lại theo tín hiệu `org_review_items_changed` của stream cấp BTC (`StatusBannerStack` invalidate khóa này); stream
 * chưa kết nối (`live` `false`) thì polling 10 giây. Tải lần đầu lỗi → không badge; lần tải lại lỗi giữ số đã tải được
 * gần nhất (401, bị xóa khỏi BTC do khung xử lý).
 */
function useReviewBadgeCount(
  orgId: string,
  enabled: boolean,
  live: boolean,
): number | undefined {
  return useQuery({
    queryKey: reviewQueueSummaryQueryKey(orgId),
    queryFn: ({ signal }) => fetchReviewQueueSummary(orgId, signal),
    select: (summary) => summary.openCount,
    enabled,
    refetchInterval: live ? false : REVIEW_QUEUE_POLL_MS,
  }).data;
}

/**
 * Khung dashboard của một BTC (UX-DR34). Tải memberships trước (Story 10.4):
 * - có Sự kiện được giao ở `orgId` mà không là Owner → chế độ thành viên: tên BTC và tập quyền theo Sự kiện lấy từ
 *   memberships, không gọi `GET /v1/orgs/:orgId` (route đó chỉ Owner);
 * - còn lại → `GET /v1/orgs/:orgId` như trước (guard api là nguồn sự thật về Owner): tải được thì là Owner, không thì
 *   `empty-state` không có quyền.
 * Rồi bọc trang con bằng sidebar (≥ `md`) hoặc `bottom-tab-bar` (< `md`), với dải `status-banner` (thông báo trạng thái
 * của BTC, UX-DR8) ở đầu vùng nội dung. Mục "Cần xử lý" mang badge số mục `open` (Story 4.3), cập nhật theo stream cấp
 * BTC của dải banner. Thành viên chỉ Soát vé không gọi được các route đọc chung của dashboard nên không có dải banner.
 * 401 → đăng nhập kèm `returnTo` là trang hiện tại; `NOT_A_MEMBER` khi mở BTC → `empty-state` (trang của một Sự kiện:
 * "Không tìm thấy Sự kiện", như Sự kiện không tồn tại), không render điều hướng. Owner: mất BTC sau khi BTC đã tải
 * (BTC vừa có Owner mới, `useRemovedMidSession`) → `Dialog` không đóng được, "Đồng ý" chuyển sang BTC đầu tiên còn lại, không còn BTC nào thì sang
 * `/btc`. Thành viên: mất một quyền hoặc bị thu hồi giữa phiên → `useEventAccessChanges`; tự "Rời Sự kiện" ở menu tài
 * khoản (Story 10.5-b) → `useDepartingAfterLeave` giữ khung đang tải tới khi về trang đích, không `Dialog` thu hồi.
 */
export function DashboardShell({
  orgId,
  children,
}: {
  orgId: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
  });
  const listed = useMemo(
    () => (memberships.data ? organizationAccessOf(memberships.data, orgId) : null),
    [memberships.data, orgId],
  );
  const memberAccess = listed?.viewer === "member" ? listed : null;
  const revokedAccess = useEventAccessChanges(orgId, memberAccess, pathname);
  const departing = useDepartingAfterLeave(orgId, memberships.data, memberAccess, pathname);
  const org = useQuery({
    queryKey: organizationQueryKey(orgId),
    queryFn: ({ signal }) => fetchOrganization(orgId, signal),
    // Memberships đã có kết quả (kể cả lỗi) và tài khoản không ở chế độ thành viên của BTC này (vừa bị thu hồi cũng không
    // gọi: api chỉ còn trả 403).
    enabled: !memberships.isPending && memberAccess === null && revokedAccess === null && !departing,
  });
  const ownerAccess = useMemo<OrganizationAccess | null>(
    () =>
      org.data
        ? { id: org.data.id, name: org.data.name, viewer: "owner", events: [] }
        : null,
    [org.data],
  );
  const current = memberAccess ?? ownerAccess;
  // Bị thu hồi: giữ khung với quyền ngay trước đó tới khi bấm "Đồng ý" (memberships tải lại đã không còn Sự kiện đó).
  const access = revokedAccess?.access ?? current;

  // Memberships trong cache nói "không có gì" mà api báo thiếu quyền (không phải người ngoài): tài khoản là thành viên
  // của một Sự kiện ở BTC này, memberships đã cũ → tải lại một lần.
  const staleMemberships =
    memberAccess === null && hasErrorCode(org.error, ErrorCode.FORBIDDEN_ROLE);
  const refreshedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!staleMemberships || refreshedFor.current === orgId) return;
    refreshedFor.current = orgId;
    void queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
  }, [staleMemberships, orgId, queryClient]);

  const [liveConnected, setLiveConnected] = useState(false);
  const withBanners = access !== null && hasDashboardAccess(access);
  const reviewCount = useReviewBadgeCount(
    orgId,
    access !== null &&
      revokedAccess === null &&
      canAccess(access, Permission.REVIEW_QUEUE_HANDLE),
    liveConnected && withBanners,
  );

  const notAMember = hasErrorCode(org.error, ErrorCode.NOT_A_MEMBER);
  const removedMidSession = useRemovedMidSession(orgId, org.data !== undefined);
  const removed =
    removedMidSession || (org.data !== undefined && notAMember);
  const [leavingFrom, setLeavingFrom] = useState<string | null>(null);
  const leaving = leavingFrom === orgId;

  useEffect(() => {
    if (!removed) return;
    // Rời trang rồi mới bỏ BTC khỏi cache: quay lại BTC này thì tải lại (và thấy `empty-state`) thay vì dữ liệu cũ.
    return () =>
      queryClient.removeQueries({
        queryKey: organizationQueryKey(orgId),
        exact: true,
      });
  }, [removed, orgId, queryClient]);

  /** "Đồng ý": tải lại danh sách BTC (đã không còn BTC này) rồi sang BTC đầu tiên, không còn thì sang `/btc` (trạng thái rỗng). */
  const leave = async () => {
    if (leaving) return;
    setLeavingFrom(orgId);
    let target = DEFAULT_RETURN_TO;
    try {
      const list = await queryClient.fetchQuery({
        queryKey: MEMBERSHIPS_QUERY_KEY,
        queryFn: ({ signal }) => fetchMemberships(signal),
        staleTime: 0,
      });
      const next = list.organizations.find(
        (m) => m.organizationId.toLowerCase() !== orgId.toLowerCase(),
      );
      // Không còn BTC nào: trang đích `/btc` (Sự kiện được giao, hoặc trạng thái "chưa thuộc ban tổ chức nào").
      target = next ? organizationDashboardPath(next.organizationId) : ORGANIZATIONS_PATH;
    } catch {
      // Không tải được danh sách: về trang chủ.
    }
    router.replace(target);
  };

  /** "Đồng ý" của `Dialog` mất quyền Sự kiện: về trang đích (memberships đã tải lại lúc phát hiện). */
  const leaveRevokedEvent = () => {
    if (leaving) return;
    setLeavingFrom(orgId);
    router.replace(ORGANIZATIONS_PATH);
  };

  const unauthenticated =
    hasErrorCode(memberships.error, ErrorCode.UNAUTHENTICATED) ||
    hasErrorCode(org.error, ErrorCode.UNAUTHENTICATED);
  useEffect(() => {
    if (!unauthenticated) return;
    // Bỏ BTC và memberships khỏi cache: nếu 401 đến lúc tải lại nền (đã có data), TanStack Query giữ lỗi đó suốt lần
    // refetch khi quay lại sau đăng nhập, và trang sẽ bị đẩy về đăng nhập lần nữa.
    queryClient.removeQueries({ queryKey: organizationQueryKey(orgId) });
    queryClient.removeQueries({ queryKey: MEMBERSHIPS_QUERY_KEY });
    // Giữ cả query và hash như `Providers`.
    router.replace(loginPathAfter401(`${pathname}${window.location.search}${window.location.hash}`));
  }, [unauthenticated, pathname, router, queryClient, orgId]);

  // 401 chuyển sang đăng nhập ở effect trên; CONSENT_REQUIRED do `Providers` chuyển sang màn đồng ý.
  const redirecting =
    unauthenticated ||
    hasErrorCode(memberships.error, ErrorCode.CONSENT_REQUIRED) ||
    hasErrorCode(org.error, ErrorCode.CONSENT_REQUIRED);
  // Chưa biết quyền: memberships đang tải, hoặc (không ở chế độ thành viên) BTC đang tải; memberships cũ đang tải lại.
  const resolving =
    access === null &&
    (memberships.isPending ||
      org.isPending ||
      (staleMemberships && memberships.isFetching));
  // Vừa tự rời Sự kiện đang mở (hoặc Sự kiện cuối cùng ở BTC này): giữ khung đang tải tới khi sang trang đích `/btc`.
  if (resolving || redirecting || departing) {
    return (
      <div className="flex min-h-dvh">
        {/* Giữ chỗ sidebar để nội dung không nhảy khi điều hướng hiện ra. */}
        <div
          aria-hidden="true"
          className="hidden w-16 shrink-0 bg-stage md:block lg:w-sidebar-width"
        />
        <ContentColumn withTabBar={false}>
          <LoadingContent />
        </ContentColumn>
      </div>
    );
  }

  // Lỗi khi tải lại nền (đã có dữ liệu) thì giữ khung; NOT_A_MEMBER lúc đó là BTC vừa có Owner mới (Dialog bên dưới).
  if (!access) {
    return (
      <ContentColumn withTabBar={false}>
        {notAMember ? (
          eventIdOfPath(orgId, pathname) ? (
            // Sự kiện của BTC lạ: cùng một trang với Sự kiện không tồn tại, không lộ gì thêm.
            <div className="pt-2">
              <EventNotFound backHref={ORGANIZATIONS_PATH} scope="account" />
            </div>
          ) : (
            <EmptyState
              icon={ShieldX}
              title="Bạn không có quyền xem BTC này."
              description="Kiểm tra lại đường link, hoặc mở BTC của bạn từ menu tài khoản."
            />
          )
        ) : (
          <div className="pt-2">
            <StatusBanner
              tone="danger"
              title="Chưa tải được BTC"
              description={
                org.error instanceof ApiError
                  ? org.error.message
                  : "Vui lòng thử lại."
              }
              action={
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    // Memberships tải được nhưng có thể đã cũ (vừa được mời vào một Sự kiện của BTC này): tải lại cả hai.
                    void memberships.refetch();
                    void org.refetch();
                  }}
                >
                  Thử lại
                </Button>
              }
            />
          </div>
        )}
      </ContentColumn>
    );
  }

  const organization = access;
  const membershipsState = {
    data: memberships.data,
    isError: memberships.isError,
  };
  // So với `orgId` của URL (cùng dạng với pathname), không với id api trả về.
  const active = activeSection(orgId, pathname);

  return (
    <CurrentOrganizationProvider value={organization}>
      <OrganizationLiveProvider connected={liveConnected && withBanners}>
        <SkipToContent />
        <div className="flex min-h-dvh">
          <DashboardSidebar
            organization={organization}
            memberships={membershipsState}
            active={active}
            reviewCount={reviewCount}
          />
          <ContentColumn
            withTabBar
            banners={
              withBanners && revokedAccess === null ? (
                // `key` theo tập quyền: quyền của stream cấp BTC chụp lúc mở, nên memberships đổi thì mở lại stream.
                <StatusBannerStack
                  key={accessSignature(organization)}
                  orgId={orgId}
                  onConnectedChange={setLiveConnected}
                />
              ) : undefined
            }
          >
            {/* Đã bị thu hồi: không render trang con (mọi request của nó đều bị api chặn), chỉ còn `Dialog`. */}
            {revokedAccess === null ? children : <LoadingContent />}
          </ContentColumn>
          <BottomTabBar
            organization={organization}
            memberships={membershipsState}
            active={active}
            reviewCount={reviewCount}
          />
        </div>
        <RemovedFromOrganizationDialog
          open={removed && revokedAccess === null}
          organizationName={organization.name}
          leaving={leaving}
          onConfirm={() => void leave()}
        />
        <EventAccessRevokedDialog
          open={revokedAccess !== null}
          eventName={revokedAccess?.eventName ?? null}
          expired={revokedAccess?.expired ?? false}
          leaving={leaving}
          onConfirm={leaveRevokedEvent}
        />
      </OrganizationLiveProvider>
    </CurrentOrganizationProvider>
  );
}
