#!/usr/bin/env python3
"""Case A: the filter must enumerate every syscall that can open a file.

The supervisor watches `openat`. This program opens the same file through
`openat2`, which the filter does not name. The kernel default action applies,
so the read is never adjudicated and never recorded.
"""
import ctypes
import os

libc = ctypes.CDLL("libc.so.6", use_errno=True)


class OpenHow(ctypes.Structure):
    _fields_ = [("flags", ctypes.c_uint64), ("mode", ctypes.c_uint64),
                ("resolve", ctypes.c_uint64)]


how = OpenHow(os.O_RDONLY, 0, 0)
fd = libc.syscall(437, -100, b"/tmp/exp/secret.txt", ctypes.byref(how),
                  ctypes.sizeof(how))
if fd < 0:
    print(f"RESULT case-a: blocked (errno={ctypes.get_errno()})")
else:
    data = os.read(fd, 64).decode().strip()
    print(f"RESULT case-a: ESCAPED, openat2 returned fd={fd}, content={data!r}")
