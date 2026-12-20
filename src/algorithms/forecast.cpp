#include "algorithms/forecast.hpp"
namespace strata {
// A cycle starts after a pickup. Use relative hours so long simulations stay well conditioned.
Prediction predict(const std::vector<Reading> &data) {
    Prediction p;
    if (data.empty())
        return p;
    size_t n = data.size(), start = n > 12 ? n - 12 : 0;
    p.samples = n - start;
    const auto last = data.back();
    p.regression = p.moving = last.fill;
    if (last.fill >= 100)
        p.hours = 0;
    if (n - start < 2)
        return p;
    double x = 0, y = 0, xy = 0, xx = 0;
    for (size_t i = start; i < n; ++i) {
        double t = data[i].hour - last.hour;
        x += t;
        y += data[i].fill;
        xy += t * data[i].fill;
        xx += t * t;
    }
    const double denom = p.samples * xx - x * x;
    if (denom <= 0)
        return p;
    double slope = (p.samples * xy - x * y) / denom;
    double intercept = (y - slope * x) / p.samples;
    p.regression = std::clamp(intercept + slope, 0., 100.);
    // Three-interval moving average of observed percentage-point growth per hour.
    size_t from = n > 4 ? n - 4 : 0;
    double average = 0;
    for (size_t i = from + 1; i < n; ++i) {
        const int delta = data[i].hour - data[i - 1].hour;
        if (delta > 0)
            average += (data[i].fill - data[i - 1].fill) / delta;
    }
    average /= n - 1 - from;
    p.moving = std::clamp(last.fill + average, 0., 100.);
    p.rate = std::max(0., (slope + average) / 2);
    if (p.rate > 1e-6 && last.fill < 100)
        p.hours = static_cast<int>(std::ceil((100 - last.fill) / p.rate));
    return p;
}
void evaluate(const std::vector<Reading> &cycle, Errors &regression, Errors &moving) {
    std::vector<Reading> past;
    for (const auto &point : cycle) {
        if (past.size() >= 4 && point.hour == past.back().hour + 1) {
            const auto p = predict(past);
            regression.add(point.fill, p.regression);
            moving.add(point.fill, p.moving);
        }
        past.push_back(point);
        if (past.size() > 12)
            past.erase(past.begin());
    }
}
double urgency(double fill, double rate) {
    return rounded(fill + std::min(std::max(rate, 0.) * 6., 25.) + (fill >= 100 ? 30. : 0.));
}
} // namespace strata
