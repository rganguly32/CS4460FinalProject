/******************************************
 Alluvial diagram: Daily usage -> Sleep quality -> GPA
 Data: Social_media_impact_on_life.csv (Kaggle)

 Structure:
   1. AXES config        - which variables are columns and how students are binned
   2. dataPreprocessor   - converts CSV strings to numbers
   3. computeLayout      - groups students into ribbons and computes positions
   4. drawAlluvial       - draws ribbons, boxes, and labels from a layout
 Filters (added later) only need to call
 drawAlluvial(computeLayout(filteredStudents)).
******************************************/

// ---------- 1. Axis configuration ----------
// Each axis is one column of the diagram. Categories are listed top to bottom.
// bin(d) returns the index of the category a student falls into.
var AXES = [
    {
        title: 'Daily usage',
        categories: ['Low (<4 h)', 'Medium (4–7 h)', 'High (7+ h)'],
        bin: function (d) {
            if (d.usageHours < 4) return 0;
            if (d.usageHours < 7) return 1;
            return 2;
        }
    },
    {
        title: 'Sleep quality',
        categories: ['Good (4–5)', 'Fair (3)', 'Poor (1–2)'],
        bin: function (d) {
            if (d.sleepQuality >= 4) return 0;
            if (d.sleepQuality === 3) return 1;
            return 2;
        }
    },
    {
        title: 'GPA',
        categories: ['3.5+', '3.0–3.5', 'Under 3.0'],
        bin: function (d) {
            if (d.gpa >= 3.5) return 0;
            if (d.gpa >= 3.0) return 1;
            return 2;
        }
    }
];

// Ribbon color comes from the first axis (usage level): low, medium, high
var usageColors = ['#4C80D9', '#EDB536', '#DB5A5A'];
var usageNames = ['Low usage', 'Medium usage', 'High usage'];

// ---------- Layout parameters ----------
var svg = d3.select('#alluvial');
var svgWidth = +svg.attr('width');
var svgHeight = +svg.attr('height');

var padding = { t: 40, r: 150, b: 10, l: 150 };
var chartWidth = svgWidth - padding.l - padding.r;
var chartHeight = svgHeight - padding.t - padding.b;

var nodeWidth = 24;     // width of the dark category boxes
var nodePadding = 14;   // vertical gap between boxes on the same axis

// x position (left edge of the box) for each axis
var xScale = d3.scalePoint()
    .domain(d3.range(AXES.length))
    .range([0, chartWidth - nodeWidth]);

var chartG = svg.append('g')
    .attr('transform', 'translate(' + [padding.l, padding.t] + ')');

// Layers so ribbons are always drawn behind boxes and labels
var ribbonLayer = chartG.append('g').attr('class', 'ribbons');
var nodeLayer = chartG.append('g').attr('class', 'nodes');

// Axis titles above each column
chartG.selectAll('.axis-title')
    .data(AXES)
    .enter()
    .append('text')
    .attr('class', 'axis-title')
    .attr('x', function (d, i) { return xScale(i) + nodeWidth / 2; })
    .attr('y', -16)
    .text(function (d) { return d.title; });


// ---------- 2. Data preprocessing ----------
// Keep the columns we bin on now, plus the ones the filters will use later.
function dataPreprocessor(row) {
    return {
        id: row.Student_ID,
        usageHours: +row.Daily_Usage_Hours,
        sleepQuality: +row.Sleep_Quality_Score,
        // Some students have no GPA; mark those as null so we can drop them
        gpa: row.Academic_Performance_GPA === '' ? null : +row.Academic_Performance_GPA,
        platform: row.Primary_Platform,
        lateNight: row.Late_Night_Usage === 'True',
        academicLevel: row.Academic_Level
    };
}


// ---------- 3. Layout ----------
// Groups students by their category on every axis. Each unique combination
// (e.g. High usage -> Poor sleep -> Under 3.0) becomes one ribbon.
function computeLayout(students) {
    var total = students.length;

    // Count students per combination of categories, keyed like "2-2-1"
    var counts = {};
    for (var s = 0; s < students.length; s++) {
        var key = AXES.map(function (axis) { return axis.bin(students[s]); }).join('-');
        if (counts[key] === undefined) counts[key] = 0;
        counts[key] += 1;
    }

    // Turn the counts into an array of ribbon objects
    var ribbons = [];
    for (var ribbonKey in counts) {
        ribbons.push({
            key: ribbonKey,
            cats: ribbonKey.split('-').map(Number), // category index on each axis
            count: counts[ribbonKey],
            y0: [],  // top edge of the ribbon at each axis (filled in below)
            y1: []   // bottom edge of the ribbon at each axis
        });
    }

    // Pixels per student. The axis with the most categories decides how much
    // space is lost to padding, so every column has the same total height.
    var maxCategories = d3.max(AXES, function (a) { return a.categories.length; });
    var k = (chartHeight - nodePadding * (maxCategories - 1)) / total;

    var nodes = [];

    AXES.forEach(function (axis, i) {
        var y = 0;

        axis.categories.forEach(function (label, j) {
            // Ribbons passing through this box
            var inNode = ribbons.filter(function (r) { return r.cats[i] === j; });

            // Order ribbons inside the box: by usage first so colors stay
            // together, then by the other axes to reduce crossings.
            var sortAxes = d3.range(AXES.length).filter(function (a) { return a !== i; });
            inNode.sort(function (a, b) {
                for (var s = 0; s < sortAxes.length; s++) {
                    var diff = a.cats[sortAxes[s]] - b.cats[sortAxes[s]];
                    if (diff !== 0) return diff;
                }
                return 0;
            });

            var count = d3.sum(inNode, function (r) { return r.count; });
            var node = {
                key: i + '-' + j,
                axis: i,
                label: label,
                count: count,
                percent: total > 0 ? count / total : 0,
                x: xScale(i),
                y0: y,
                y1: y + count * k
            };
            nodes.push(node);

            // Stack the ribbon slices inside this box
            var sliceY = node.y0;
            inNode.forEach(function (r) {
                r.y0[i] = sliceY;
                r.y1[i] = sliceY + r.count * k;
                sliceY = r.y1[i];
            });

            // Skip the gap for empty categories so boxes don't float apart
            if (count > 0) y = node.y1 + nodePadding;
        });
    });

    return { total: total, nodes: nodes, ribbons: ribbons };
}

// Builds the SVG path for one ribbon. It runs along the top edge from the
// first axis to the last, then back along the bottom edge, with smooth
// S-curves between axes. It passes straight through the middle boxes.
function ribbonPath(r) {
    var n = AXES.length;
    var path = d3.path();

    // Top edge, left to right
    path.moveTo(xScale(0) + nodeWidth, r.y0[0]);
    for (var i = 0; i < n - 1; i++) {
        var xa = xScale(i) + nodeWidth;   // right edge of this box
        var xb = xScale(i + 1);           // left edge of the next box
        var xm = (xa + xb) / 2;
        path.bezierCurveTo(xm, r.y0[i], xm, r.y0[i + 1], xb, r.y0[i + 1]);
        if (i + 1 < n - 1) path.lineTo(xb + nodeWidth, r.y0[i + 1]);
    }

    // Bottom edge, right to left
    path.lineTo(xScale(n - 1), r.y1[n - 1]);
    for (var j = n - 1; j > 0; j--) {
        var xr = xScale(j);                 // left edge of this box
        var xl = xScale(j - 1) + nodeWidth; // right edge of the previous box
        var xm2 = (xl + xr) / 2;
        if (j < n - 1) path.lineTo(xr, r.y1[j]);
        path.bezierCurveTo(xm2, r.y1[j], xm2, r.y1[j - 1], xl, r.y1[j - 1]);
    }
    path.closePath();
    return path.toString();
}


// ---------- 4. Drawing ----------
var formatCount = d3.format(',');
var formatPercent = d3.format('.0%');

function drawAlluvial(layout) {
    d3.select('#student-count').text(formatCount(layout.total));

    // Ribbons: enter -> update -> exit, keyed so filters can update them in place later
    var ribbons = ribbonLayer.selectAll('.ribbon')
        .data(layout.ribbons, function (d) { return d.key; });

    var ribbonsEnter = ribbons.enter()
        .append('path')
        .attr('class', 'ribbon');

    ribbonsEnter.merge(ribbons)
        .attr('d', ribbonPath)
        .attr('fill', function (d) { return usageColors[d.cats[0]]; });

    ribbons.exit().remove();

    // One group per category box: box rect + label background + label text
    var nodes = nodeLayer.selectAll('.node')
        .data(layout.nodes, function (d) { return d.key; });

    var nodesEnter = nodes.enter()
        .append('g')
        .attr('class', 'node');

    nodesEnter.append('rect').attr('class', 'node-box');
    nodesEnter.append('rect').attr('class', 'label-bg');
    var labelsEnter = nodesEnter.append('text').attr('class', 'node-label');
    labelsEnter.append('tspan').attr('class', 'name');
    labelsEnter.append('tspan').attr('class', 'count');

    nodes.exit().remove();

    var nodeGroups = nodesEnter.merge(nodes);

    nodeGroups.select('.node-box')
        .attr('x', function (d) { return d.x; })
        .attr('y', function (d) { return d.y0; })
        .attr('width', nodeWidth)
        .attr('height', function (d) { return Math.max(0, d.y1 - d.y0); });

    var lastAxis = AXES.length - 1;

    // First axis: labels to the left. Every other axis: labels to the right.
    var labels = nodeGroups.select('.node-label')
        .attr('text-anchor', function (d) { return d.axis === 0 ? 'end' : 'start'; })
        .attr('transform', function (d) {
            var x = d.axis === 0 ? d.x - 8 : d.x + nodeWidth + 8;
            var y = (d.y0 + d.y1) / 2 - 6;
            return 'translate(' + x + ',' + y + ')';
        });

    labels.select('.name')
        .attr('x', 0)
        .text(function (d) { return d.label; });

    labels.select('.count')
        .attr('x', 0)
        .attr('dy', '1.2em')
        .text(function (d) {
            return formatCount(d.count) + ' (' + formatPercent(d.percent) + ')';
        });

    // Middle axes sit on top of ribbons, so give their labels a white background
    nodeGroups.select('.label-bg')
        .each(function (d) {
            var isMiddle = d.axis > 0 && d.axis < lastAxis;
            var box = this.parentNode.querySelector('.node-label').getBBox();
            var t = d3.select(this.parentNode).select('.node-label').attr('transform');
            d3.select(this)
                .attr('display', isMiddle ? null : 'none')
                .attr('transform', t)
                .attr('x', box.x - 4)
                .attr('y', box.y - 2)
                .attr('width', box.width + 8)
                .attr('height', box.height + 4);
        });

    // Hide boxes and labels for empty categories (matters once filters exist)
    nodeGroups.attr('display', function (d) { return d.count > 0 ? null : 'none'; });
}


// ---------- Legend ----------
var legendItems = d3.select('#legend')
    .selectAll('.legend-item')
    .data(usageNames)
    .enter()
    .append('div')
    .attr('class', 'legend-item');

legendItems.append('div')
    .attr('class', 'legend-swatch')
    .style('background', function (d, i) { return usageColors[i]; });

legendItems.append('span')
    .text(function (d) { return d; });


// ---------- Load data and draw ----------
var allStudents;

d3.csv('Social_media_impact_on_life.csv', dataPreprocessor).then(function (data) {
    // Drop the 85 students with no GPA: they can't be placed on the GPA axis
    allStudents = data.filter(function (d) { return d.gpa !== null; });
    drawAlluvial(computeLayout(allStudents));
});
