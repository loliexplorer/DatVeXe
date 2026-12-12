import React from "react";
import {
  BusFront,
  Ticket,
  ShieldCheck,
  UserCheck,
  LogOut,
} from "lucide-react";

export default function Navbar({
  currentUser,
  onReset,
  onOpenAuth,
  onLogout,
  onOpenMyTickets,
  onOpenProfile,
  onOpenAdminMode,
}) {
  const navText = "text-[#B1D99A] hover:text-white transition-colors";

  return (
    <header className="sticky top-0 z-50 bg-[#054241]/95 backdrop-blur-md text-white shadow-lg border-b border-[#0B5552]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-16 py-2 gap-4">
          {/* Logo */}
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-3 shrink-0 cursor-pointer group"
          >
            <div className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl bg-[#B1D99A] p-1 shadow-md group-hover:scale-105 transition-transform">
              <img
                src="/logo.png"
                alt="GreenC"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="text-left">
              <span className="block text-xl font-extrabold tracking-tight text-white leading-tight">
                GreenC
              </span>
              <span className="block text-[10px] text-[#DAE5C7] font-medium tracking-wider uppercase whitespace-nowrap">
                Hệ thống đặt xe xanh
              </span>
            </div>
          </button>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-semibold whitespace-nowrap">
            <button type="button" onClick={onReset} className={navText}>
              Trang chủ
            </button>

            <a href="/#popular-routes" className={navText}>
              Tuyến phổ biến
            </a>

            <button
              type="button"
              onClick={onOpenMyTickets}
              className={`flex items-center gap-1.5 ${navText}`}
            >
              <Ticket className="w-4 h-4" />
              Vé của tôi
            </button>

            {currentUser?.role === "DRIVER" && (
              <a
                href="/driver.html"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#B1D99A] text-[#601800] hover:bg-[#DAE5C7] transition-all font-bold text-xs"
              >
                <BusFront className="w-3.5 h-3.5" />
                Cổng tài xế
              </a>
            )}

            {currentUser?.role === "ADMIN" && (
              <button
                type="button"
                onClick={onOpenAdminMode}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#B1D99A] text-[#601800] hover:bg-[#DAE5C7] transition-all font-bold text-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Cổng Quản Trị (Admin)
              </button>
            )}
          </nav>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-3 shrink-0">
            {currentUser ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="flex items-center gap-2 cursor-pointer bg-[#003D3B] hover:bg-[#0B5552] px-2 sm:px-3 py-1.5 rounded-xl border border-[#B1D99A]/30 transition-all"
                  title="Xem hồ sơ & Cài đặt tài khoản"
                >
                  <div className="w-7 h-7 rounded-full bg-[#B1D99A] text-[#601800] font-black flex items-center justify-center text-xs shrink-0">
                    {currentUser.fullName?.charAt(0) || "U"}
                  </div>

                  <div className="text-left hidden sm:block">
                    <span className="text-xs font-bold block leading-tight text-white">
                      {currentUser.fullName}
                    </span>

                    {currentUser.role === "ADMIN" ? (
                      <span className="text-[10px] text-[#B1D99A] uppercase font-semibold">
                        Quản trị viên
                      </span>
                    ) : currentUser.role === "DRIVER" ? (
                      <span className="text-[10px] text-[#B1D99A] uppercase font-semibold">
                        Tài xế
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#DAE5C7] uppercase font-bold">
                        {currentUser.membershipTier === "GOLD"
                          ? "Hội viên Vàng"
                          : currentUser.membershipTier === "SILVER"
                            ? "Hội viên Bạc"
                            : "Hội viên Đồng"}
                      </span>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onLogout}
                  title="Đăng xuất"
                  className="w-9 h-9 rounded-xl bg-[#003D3B] hover:bg-rose-500/20 hover:text-rose-300 text-[#B1D99A] flex items-center justify-center transition-all border border-[#B1D99A]/30"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-[#B1D99A] hover:bg-[#DAE5C7] text-[#601800] font-bold text-xs sm:text-sm transition-all shadow-md active:scale-95 whitespace-nowrap"
              >
                <UserCheck className="w-4 h-4" />
                <span>Đăng nhập / Đăng ký</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
