// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

/// A narrow policy for the message passed to the vlayer email precompile.
/// This validates coverage and alignment. Signature verification remains in raw.verify().
library SignedHeaders {
    error InvalidEnvelope();

    function _lower(bytes1 b) private pure returns (bytes1) {
        return b >= "A" && b <= "Z" ? bytes1(uint8(b) + 32) : b;
    }

    function _space(bytes1 b) private pure returns (bool) {
        return b == " " || b == "\t";
    }

    function _fold(bytes1 b) private pure returns (bool) {
        return _space(b) || b == "\r" || b == "\n";
    }

    function _find(bytes calldata s, uint256 i, bytes1 end) private pure returns (uint256) {
        while (i < s.length && s[i] != end) ++i;
        return i;
    }

    // An RFC 5322 field may continue on a whitespace-prefixed line.
    function _headerEnd(bytes calldata raw, uint256 start) private pure returns (uint256 end) {
        end = start;
        do {
            end = _find(raw, end, "\n");
            if (end == raw.length || end > 32768) revert InvalidEnvelope();
            ++end;
        } while (end < raw.length && _space(raw[end]));
    }

    function _trim(bytes calldata s) private pure returns (bytes calldata) {
        uint256 i = 0;
        uint256 j = s.length;
        while (i < j && _fold(s[i])) ++i;
        while (j > i && _fold(s[j - 1])) --j;
        return s[i:j];
    }

    function _equals(bytes calldata s, bytes memory lower) private pure returns (bool) {
        if (s.length != lower.length) return false;
        for (uint256 i; i < s.length; ++i) {
            if (_lower(s[i]) != lower[i]) return false;
        }
        return true;
    }

    function _coverage(bytes calldata value) private pure {
        bool from = false;
        bool subject = false;
        uint256 i = 0;
        while (i < value.length) {
            uint256 end = _find(value, i, ":");
            bytes calldata name = _trim(value[i:end]);
            if (_equals(name, "from")) from = true;
            if (_equals(name, "subject")) subject = true;
            i = end + 1;
        }
        if (!from || !subject) revert InvalidEnvelope();
    }

    function _policyTag(bytes calldata tag, bytes memory domain) private pure returns (uint256) {
        uint256 eq = _find(tag, 0, "=");
        if (eq == 0 || eq == tag.length) revert InvalidEnvelope();
        bytes calldata name = _trim(tag[:eq]);
        bytes calldata value = _trim(tag[eq + 1:]);
        // No partial body, even when the declared length covers the current text.
        if (_equals(name, "l")) revert InvalidEnvelope();
        if (_equals(name, "d")) {
            if (name[0] != "d" || !_equals(value, domain)) revert InvalidEnvelope();
            return 1;
        }
        if (_equals(name, "h")) {
            if (name[0] != "h") revert InvalidEnvelope();
            _coverage(value);
            return 2;
        }
        if (_equals(name, "a")) {
            if (name[0] != "a" || !_equals(value, "rsa-sha256")) revert InvalidEnvelope();
            return 4;
        }
        return 0;
    }

    function _tags(bytes calldata s, bytes memory domain) private pure {
        uint256 flags = 0;
        uint256 i = 0;
        while (i < s.length) {
            uint256 end = _find(s, i, ";");
            bytes calldata tag = _trim(s[i:end]);
            i = end + 1;
            if (tag.length == 0 && i > s.length) break;
            uint256 flag = _policyTag(tag, domain);
            if ((flags & flag) != 0) revert InvalidEnvelope();
            flags |= flag;
        }
        if (flags != 7) revert InvalidEnvelope();
    }

    /// Accept CRLF or LF. Verify singleton fields on the exact SDK-supplied message.
    function check(bytes calldata raw, bytes memory domain) internal pure {
        uint256 i = 0;
        uint256 flags = 0;
        while (i < raw.length) {
            uint256 end = _headerEnd(raw, i);
            uint256 stop = end - 1;
            if (stop > i && raw[stop - 1] == "\r") --stop;
            if (stop == i) {
                if (flags != 7) revert InvalidEnvelope();
                return;
            }
            uint256 colon = _find(raw[:stop], i, ":");
            if (colon == i || colon == stop) revert InvalidEnvelope();
            bytes calldata name = raw[i:colon];
            for (uint256 j; j < name.length; ++j) {
                if (uint8(name[j]) < 33 || uint8(name[j]) > 126) revert InvalidEnvelope();
            }
            uint256 flag = 0;
            if (_equals(name, "from")) flag = 1;
            if (_equals(name, "subject")) flag = 2;
            if (_equals(name, "dkim-signature")) {
                flag = 4;
                // Only trim folding whitespace at DKIM token boundaries.
                bytes calldata signature = raw[colon + 1:stop];
                _tags(signature, domain);
            }
            if ((flags & flag) != 0) revert InvalidEnvelope();
            flags |= flag;
            i = end;
        }
        revert InvalidEnvelope();
    }
}
