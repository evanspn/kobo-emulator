/* qemu-fakedev: fake Kobo Libra Colour devices inside qemu-arm (linux-user), for
 * static guests that LD_PRELOAD cannot reach. Included into
 * linux-user/syscall.c; do_ioctl() asks fakedev_ioctl() first.
 *   QEMU_FAKEFB=/dev/fb0          a plain file the guest mmaps; we answer
 *                                 FBIOGET/PUT_VSCREENINFO, FBIOGET_FSCREENINFO
 *                                 (1264x1680, 32bpp RGBA) and accept the MTK
 *                                 hwtcon ioctls ('F' 0x2e update, 0x2f, 0x37...);
 *                                 each update copies the fb to $QEMU_FAKEFB_OUT/fb0.raw
 *                                 and then bumps fb0.seq (both written via tmp+rename).
 *   QEMU_FAKEINPUT=/dev/input/event1  a FIFO; we answer the evdev capability
 *                                 ioctls as a multitouch panel (EVIOCGBIT/EVIOCGABS),
 *                                 reads are raw 32-bit input_event structs. */
#include <linux/fb.h>
#include <pthread.h>

#define FAKE_W 1264
#define FAKE_H 1680
static uint32_t fake_rotate = 1;
static unsigned long fake_seq;

static int fakedev_kind(int fd)
{
    const char *fb = getenv("QEMU_FAKEFB"), *in = getenv("QEMU_FAKEINPUT");
    if (!fb && !in) {
        return 0;
    }
    char p[64], l[512];
    snprintf(p, sizeof p, "/proc/self/fd/%d", fd);
    ssize_t n = readlink(p, l, sizeof l - 1);
    if (n < 0) {
        return 0;
    }
    l[n] = 0;
    if (fb && !strcmp(l, fb)) {
        return 1;
    }
    if (in && !strcmp(l, in)) {
        return 2;
    }
    return 0;
}

static int fake_put(abi_long arg, const void *src, size_t len)
{
    void *p = lock_user(VERIFY_WRITE, arg, len, 0);
    if (!p) {
        return -TARGET_EFAULT;
    }
    memcpy(p, src, len);
    unlock_user(p, arg, len);
    return 0;
}

/* Write len bytes of buf to dir/name atomically (tmp file + rename). 0 on success. */
static int fake_write_file(const char *dir, const char *name, const void *buf, size_t len)
{
    char tmp[512], dst[512];
    if (snprintf(tmp, sizeof tmp, "%s/%s.tmp", dir, name) >= (int)sizeof tmp ||
        snprintf(dst, sizeof dst, "%s/%s", dir, name) >= (int)sizeof dst) {
        return -1;
    }
    FILE *o = fopen(tmp, "wb");
    if (!o) {
        return -1;
    }
    int bad = fwrite(buf, 1, len, o) != len;
    bad |= fclose(o) != 0;
    if (bad || rename(tmp, dst) != 0) {
        unlink(tmp);
        return -1;
    }
    return 0;
}

/* QEMU linux-user runs one host thread per guest thread, so updates can race. */
static pthread_mutex_t fake_dump_lock = PTHREAD_MUTEX_INITIALIZER;

static void fake_dump(void)
{
    const char *fb = getenv("QEMU_FAKEFB"), *out = getenv("QEMU_FAKEFB_OUT");
    if (!fb || !out) {
        return;
    }
    size_t len = (size_t)FAKE_W * FAKE_H * 4;
    pthread_mutex_lock(&fake_dump_lock);
    char *buf = g_malloc(len);
    int in = open(fb, O_RDONLY);
    if (in >= 0) {
        size_t got = 0;
        ssize_t r;
        while (got < len && (r = read(in, buf + got, len - got)) > 0) {
            got += r;
        }
        close(in);
        /* fb0.seq is only bumped once fb0.raw is fully in place. */
        if (fake_write_file(out, "fb0.raw", buf, got) == 0) {
            char seq[64];
            int n = snprintf(seq, sizeof seq, "%lu %u %u 32\n", fake_seq + 1, FAKE_W, FAKE_H);
            if (fake_write_file(out, "fb0.seq", seq, n) == 0) {
                fake_seq++;
            }
        }
    }
    g_free(buf);
    pthread_mutex_unlock(&fake_dump_lock);
}

static void fake_set_bit(uint8_t *b, size_t len, unsigned bit)
{
    if (bit / 8 < len) {
        b[bit / 8] |= 1u << (bit % 8);
    }
}

/* Returns true when it handled the ioctl (result in *ret). */
static bool fakedev_ioctl(int fd, int cmd, abi_long arg, abi_long *ret)
{
    int kind = fakedev_kind(fd);
    unsigned type = ((unsigned)cmd >> 8) & 0xff, nr = (unsigned)cmd & 0xff;
    unsigned size = ((unsigned)cmd >> 16) & 0x3fff;
    if (kind == 1 && type == 'F') {
        uint32_t v[40] = {0};
        v[0] = v[2] = FAKE_W; v[1] = v[3] = FAKE_H; v[6] = 32;
        v[8] = 0;  v[9] = 8;    /* red */
        v[11] = 8; v[12] = 8;   /* green */
        v[14] = 16; v[15] = 8;  /* blue */
        v[17] = 24; v[18] = 8;  /* transp */
        v[22] = 210; v[23] = 158; /* mm */
        v[34] = fake_rotate;
        switch (nr) {
        case 0x00: /* FBIOGET_VSCREENINFO */
            *ret = fake_put(arg, v, sizeof v);
            return true;
        case 0x01: { /* FBIOPUT_VSCREENINFO: keep the geometry, take the rotation */
            uint32_t *g = lock_user(VERIFY_READ, arg, sizeof v, 1);
            if (g) {
                fake_rotate = g[34];
                unlock_user(g, arg, 0);
            }
            v[34] = fake_rotate;
            *ret = fake_put(arg, v, sizeof v);
            return true;
        }
        case 0x02: { /* FBIOGET_FSCREENINFO, 32-bit guest layout (68 bytes) */
            uint8_t f[68] = {0};
            uint32_t smem = FAKE_W * FAKE_H * 4, line = FAKE_W * 4, visual = 2;
            memcpy(f, "hwtcon", 6);
            memcpy(f + 20, &smem, 4);
            memcpy(f + 32, &visual, 4);
            memcpy(f + 44, &line, 4);
            *ret = fake_put(arg, f, sizeof f);
            return true;
        }
        case 0x2e: /* HWTCON_SEND_UPDATE / MXCFB_SEND_UPDATE */
            fake_dump();
            *ret = 0;
            return true;
        default: /* waits, markers, pan, blank: succeed */
            *ret = 0;
            return true;
        }
    }
    if (kind == 2 && type == 'E') {
        if (nr >= 0x20 && nr < 0x40 && size) { /* EVIOCGBIT(ev, len) */
            unsigned ev = nr - 0x20;
            uint8_t b[256] = {0};
            size_t len = size < sizeof b ? size : sizeof b;
            if (ev == 0) {            /* event types: SYN KEY ABS */
                fake_set_bit(b, len, 0); fake_set_bit(b, len, 1); fake_set_bit(b, len, 3);
            } else if (ev == 1) {     /* EV_KEY: BTN_TOUCH */
                fake_set_bit(b, len, 0x14a);
            } else if (ev == 3) {     /* EV_ABS: X Y, MT slot/x/y/tracking id */
                fake_set_bit(b, len, 0x00); fake_set_bit(b, len, 0x01);
                fake_set_bit(b, len, 0x2f); fake_set_bit(b, len, 0x35);
                fake_set_bit(b, len, 0x36); fake_set_bit(b, len, 0x39);
            }
            *ret = fake_put(arg, b, len);
            if (!*ret) {
                *ret = len;
            }
            return true;
        }
        if (nr >= 0x40 && nr < 0x80) { /* EVIOCGABS(abs): struct input_absinfo */
            unsigned abs = nr - 0x40;
            int32_t a[6] = {0};
            a[2] = (abs == 0x00 || abs == 0x35) ? FAKE_W - 1
                 : (abs == 0x01 || abs == 0x36) ? FAKE_H - 1
                 : (abs == 0x39) ? 65535 : (abs == 0x2f) ? 9 : 0;
            *ret = fake_put(arg, a, sizeof a);
            return true;
        }
        if ((((unsigned)cmd >> 30) & 2) && size) { /* other reads (name, phys...): zeroed */
            uint8_t z[256] = {0};
            if (nr == 0x06) {
                strcpy((char *)z, "fake-touch");
            }
            *ret = fake_put(arg, z, size < sizeof z ? size : sizeof z);
            return true;
        }
        *ret = 0; /* EVIOCGRAB and friends */
        return true;
    }
    return false;
}
