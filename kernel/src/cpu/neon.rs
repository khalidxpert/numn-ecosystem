//! Four lanes of NEON, which every 64 bit ARM phone has.
use core::arch::aarch64::*;
use core::ops::{Add, BitAnd, Div, Mul, Neg, Sub};

use super::{LN_2, Lanes, Pairs, exp, log2};
use crate::perlin::{GRADS, Lattice};
use crate::real::Real;
use crate::split::Split;

#[derive(Clone, Copy)]
pub struct V(float32x4_t);

/// A u32 a lane, and all ones in a lane that is set when it is a mask.
#[derive(Clone, Copy)]
pub struct B(uint32x4_t);

macro_rules! binary {
    ($t:ident, $trait:ident, $f:ident, $op:ident) => {
        impl $trait for $t {
            type Output = $t;

            #[inline(always)]
            fn $f(self, o: $t) -> $t {
                unsafe { $t($op(self.0, o.0)) }
            }
        }
    };
}

binary!(V, Add, add, vaddq_f32);
binary!(V, Sub, sub, vsubq_f32);
binary!(V, Mul, mul, vmulq_f32);
binary!(V, Div, div, vdivq_f32);
binary!(B, Add, add, vaddq_u32);
binary!(B, BitAnd, bitand, vandq_u32);

impl Neg for V {
    type Output = V;

    #[inline(always)]
    fn neg(self) -> V {
        unsafe { V(vnegq_f32(self.0)) }
    }
}

impl Real for V {
    type Mask = B;
    type Bits = B;

    #[inline(always)]
    fn splat(x: f32) -> V {
        unsafe { V(vdupq_n_f32(x)) }
    }

    #[inline(always)]
    fn bits(x: u32) -> B {
        unsafe { B(vdupq_n_u32(x)) }
    }

    #[inline(always)]
    fn fma(self, b: V, c: V) -> V {
        unsafe { V(vfmaq_f32(c.0, self.0, b.0)) }
    }

    #[inline(always)]
    fn floor(self) -> V {
        unsafe { V(vrndmq_f32(self.0)) }
    }

    #[inline(always)]
    fn sqrt(self) -> V {
        unsafe { V(vsqrtq_f32(self.0)) }
    }

    #[inline(always)]
    fn abs(self) -> V {
        unsafe { V(vabsq_f32(self.0)) }
    }

    #[inline(always)]
    fn max(self, o: V) -> V {
        unsafe { V(vmaxq_f32(self.0, o.0)) }
    }

    #[inline(always)]
    fn clamp(self, lo: f32, hi: f32) -> V {
        unsafe { V(vmaxq_f32(vminq_f32(self.0, vdupq_n_f32(hi)), vdupq_n_f32(lo))) }
    }

    #[inline(always)]
    fn lt(self, o: V) -> B {
        unsafe { B(vcltq_f32(self.0, o.0)) }
    }

    #[inline(always)]
    fn le(self, o: V) -> B {
        unsafe { B(vcleq_f32(self.0, o.0)) }
    }

    #[inline(always)]
    fn gt(self, o: V) -> B {
        unsafe { B(vcgtq_f32(self.0, o.0)) }
    }

    #[inline(always)]
    fn select(mask: B, yes: V, no: V) -> V {
        unsafe { V(vbslq_f32(mask.0, yes.0, no.0)) }
    }

    #[inline(always)]
    fn any(mask: B) -> bool {
        unsafe { vmaxvq_u32(mask.0) != 0 }
    }

    #[inline(always)]
    fn to_bits(self) -> B {
        unsafe { B(vreinterpretq_u32_f32(self.0)) }
    }

    #[inline(always)]
    fn sum_f64(self) -> f64 {
        unsafe { vaddvq_f64(vaddq_f64(vcvt_f64_f32(vget_low_f32(self.0)), vcvt_high_f64_f32(self.0))) }
    }

    /// The scalar series lane by lane.
    #[inline(always)]
    fn pow(self, y: Split) -> V {
        unsafe {
            let bits = vreinterpretq_u32_f32(self.0);
            let e = vsubq_s32(vreinterpretq_s32_u32(vshrq_n_u32::<23>(bits)), vdupq_n_s32(127));
            let m = V(vreinterpretq_f32_u32(vorrq_u32(
                vandq_u32(bits, vdupq_n_u32(0x007f_ffff)),
                vdupq_n_u32(0x3f80_0000),
            )));
            let up = m.gt(V::splat(core::f32::consts::SQRT_2));
            let m = V::select(up, m * V::splat(0.5), m);
            // A set lane is all ones, minus one, so subtracting it adds one.
            let e = V(vcvtq_f32_s32(vsubq_s32(e, vreinterpretq_s32_u32(up.0))));
            let t = y.scale(log2(m, e));
            let n = (t + V::splat(0.5)).floor();
            let scale = vshlq_n_s32::<23>(vaddq_s32(vcvtq_s32_f32(n.0), vdupq_n_s32(127)));
            let p = exp(LN_2.scale(t - n)) * V(vreinterpretq_f32_s32(scale));
            V::select(t.lt(V::splat(-125.0)), V::splat(0.0), p)
        }
    }
}

/// Lane indices out of a vector, for the loads NEON has no gather for.
#[inline(always)]
fn lanes(v: uint32x4_t) -> [usize; 4] {
    unsafe {
        let (lo, hi) = (vgetq_lane_u64::<0>(vreinterpretq_u64_u32(v)), vgetq_lane_u64::<1>(vreinterpretq_u64_u32(v)));
        [lo as u32 as usize, (lo >> 32) as usize, hi as u32 as usize, (hi >> 32) as usize]
    }
}

impl Lanes for V {
    const N: usize = 4;

    #[inline(always)]
    unsafe fn load(p: *const f32) -> V {
        unsafe { V(vld1q_f32(p)) }
    }

    #[inline(always)]
    unsafe fn store(self, p: *mut f32) {
        unsafe { vst1q_f32(p, self.0) };
    }

    #[inline(always)]
    unsafe fn load_bits(p: *const u32) -> B {
        unsafe { B(vld1q_u32(p)) }
    }

    #[inline(always)]
    unsafe fn gather(base: *const f32, idx: B) -> V {
        let [a, b, c, d] = lanes(idx.0);
        unsafe {
            let v = vld1q_dup_f32(base.add(a));
            let v = vld1q_lane_f32::<1>(base.add(b), v);
            let v = vld1q_lane_f32::<2>(base.add(c), v);
            V(vld1q_lane_f32::<3>(base.add(d), v))
        }
    }

    /// A table turns the mask into the byte shuffle that packs its lanes to
    /// the front.
    #[inline(always)]
    unsafe fn compress(self, mask: B, p: *mut f32) -> usize {
        let bits = Self::bitmask(mask) as usize;
        unsafe {
            let order = vld1q_u8(PACK[bits].as_ptr());
            vst1q_f32(p, vreinterpretq_f32_u8(vqtbl1q_u8(vreinterpretq_u8_f32(self.0), order)));
        }
        bits.count_ones() as usize
    }

    #[inline(always)]
    fn not(mask: B) -> B {
        unsafe { B(vmvnq_u32(mask.0)) }
    }

    #[inline(always)]
    fn bitmask(mask: B) -> u32 {
        unsafe { vaddvq_u32(vandq_u32(mask.0, vld1q_u32([1, 2, 4, 8].as_ptr()))) }
    }

    #[inline(always)]
    fn first(n: usize) -> B {
        unsafe { B(vcgtq_u32(vdupq_n_u32(n as u32), vld1q_u32([0, 1, 2, 3].as_ptr()))) }
    }

    #[inline(always)]
    fn widen(self, acc: &mut [f64]) {
        assert!(acc.len() >= 4);
        unsafe {
            let p = acc.as_mut_ptr();
            vst1q_f64(p, vaddq_f64(vld1q_f64(p), vcvt_f64_f32(vget_low_f32(self.0))));
            vst1q_f64(p.add(2), vaddq_f64(vld1q_f64(p.add(2)), vcvt_high_f64_f32(self.0)));
        }
    }
}

impl Lattice<V> for Pairs {
    #[inline(always)]
    fn pair(&self, i: B) -> (B, B) {
        unsafe {
            let byte = vdupq_n_u32(255);
            let [a, b, c, d] = lanes(vandq_u32(i.0, byte));
            // Masked to a byte above, and the table holds 258 entries.
            let at = |k: usize| *self.0.get_unchecked(k) as u64;
            let v = vcombine_u64(vcreate_u64(at(a) | at(b) << 32), vcreate_u64(at(c) | at(d) << 32));
            let v = vreinterpretq_u32_u64(v);
            (B(vandq_u32(v, byte)), B(vshrq_n_u32::<8>(v)))
        }
    }

    /// The sixteen gradients of a column are the 64 bytes one table lookup
    /// reads.
    #[inline(always)]
    fn grad(&self, hash: B, x: V, y: V, z: V) -> V {
        unsafe {
            let at = vandq_u32(hash.0, vdupq_n_u32(15));
            let at = vreinterpretq_u8_u32(vaddq_u32(vmulq_n_u32(at, 0x0404_0404), vdupq_n_u32(0x0302_0100)));
            let column = |k: usize| V(vreinterpretq_f32_u8(vqtbl4q_u8(vld1q_u8_x4(COLUMNS[k].as_ptr().cast()), at)));
            column(0).fma(x, column(1).fma(y, column(2) * z))
        }
    }
}

/// `GRADS` by column.
static COLUMNS: [[f32; 16]; 3] = {
    let mut c = [[0.0; 16]; 3];
    let mut i = 0;
    while i < 16 {
        let mut k = 0;
        while k < 3 {
            c[k][i] = GRADS[i].0[k];
            k += 1;
        }
        i += 1;
    }
    c
};

/// For each 4 bit mask, the bytes of the lanes it sets in order.
static PACK: [[u8; 16]; 16] = {
    let mut t = [[0; 16]; 16];
    let mut m = 0;
    while m < 16 {
        let (mut l, mut n) = (0, 0);
        while l < 4 {
            if m & 1 << l != 0 {
                let mut b = 0;
                while b < 4 {
                    t[m][4 * n + b] = (4 * l + b) as u8;
                    b += 1;
                }
                n += 1;
            }
            l += 1;
        }
        m += 1;
    }
    t
};
