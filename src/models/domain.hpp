#pragma once
#include <algorithm>
#include <cmath>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <string>
#include <vector>
namespace strata {
using Json = nlohmann::json;
using std::string;
struct Error : std::runtime_error {
    int status;
    Error(int code, const string &what) : std::runtime_error(what), status(code) {}
};
inline void require(bool ok, int status, const string &message) {
    if (!ok)
        throw Error(status, message);
}
inline double rounded(double x) {
    return std::round(x * 100) / 100;
}
inline double recovery(const string &type) {
    if (type == "food")
        return .4;
    if (type == "mixed")
        return .5;
    return .7;
}
struct Reading {
    int hour;
    double fill;
};
struct Prediction {
    double regression = 0, moving = 0, rate = 0;
    int hours = -1;
    size_t samples = 0;
};
struct Errors {
    double absolute = 0, squared = 0;
    int count = 0;
    void add(double y, double estimate) {
        double e = y - estimate;
        absolute += std::abs(e);
        squared += e * e;
        ++count;
    }
    Json report() const {
        if (!count)
            return {{"n", 0}, {"mae", nullptr}, {"rmse", nullptr}};
        return {{"n", count},
                {"mae", rounded(absolute / count)},
                {"rmse", rounded(std::sqrt(squared / count))}};
    }
};
struct Candidate {
    int id, node;
    double fill, litres, score;
};
struct Tour {
    std::vector<int> order, path;
    double metres = 0, micros = 0;
};
struct Plan {
    Tour baseline, optimized;
    double load = 0;
    std::vector<int> deferred;
};
} // namespace strata
