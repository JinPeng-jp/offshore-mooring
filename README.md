# Offshore Mooring · 海上系留作业实验室

海上风电系留 ROV 三维巡检演示与简化受力仿真。场景包含 25 台单桩风机、海底电缆、海上升压站、作业母船与岸基中心。可查看巡检轨迹、放缆长度、端部张力和任务回放。

![海上风电场全景](web/comparison/after-overview.png)

## 快速启动

需要 Python 3.10 或更高版本，以及支持 WebGL 2 的浏览器。后端使用 Python 标准库，Three.js 和材质随仓库提供。

```sh
git clone https://github.com/JinPeng-jp/offshore-mooring.git
cd offshore-mooring
python3 -m app.server --host 127.0.0.1 --port 8092
```

浏览器打开 [三维仿真](http://127.0.0.1:8092/) 或 [画面对照](http://127.0.0.1:8092/comparison/index.html)。若在远程机器运行，可转发 8092 端口。服务没有账号体系，运行记录接口可读写，请仅在本机或受信网络中使用。

## 操作

1. 选择场景、水深、可用缆长、ROV 速度和单／双驻位。
2. 点击“更新场景预览”查看参数化场景，拖动旋转、滚轮缩放、右键平移。
3. 点击“运行实验”。服务器先完成数值计算并保存结果，再自动播放记录。
4. 使用水下／俯视／ROV 视角、海面开关和时间轴查看过程。播放、暂停、速度调整控制的是记录回放，不改变已计算的物理结果。
5. 选择历史实验可恢复原始配置和结果。导出 JSON 包含完整场景、帧、事件、配置和指标；CSV 为采样过程表；截图保存当前三维画面。
6. 将可用缆长调为 20 m 可观察约束拒绝和未完成实验；双驻位会先回收再转场。

## 运行与维护

可选的 systemd 用户服务模板位于 `scripts/offshore-mooring.service`，默认工作目录为 `%h/offshore-mooring`，其中 `%h` 表示用户主目录。安装前请按实际位置调整工作目录和监听地址。模板默认监听所有网络接口。

安装后可执行以下维护命令。

```sh
systemctl --user status offshore-mooring
systemctl --user restart offshore-mooring
systemctl --user stop offshore-mooring
journalctl --user -u offshore-mooring -n 50 --no-pager
```

运行核心测试：

```sh
python3 -m unittest discover -s tests -v
```

无需打开浏览器即可运行多种子、双策略对照：

```sh
python3 -m app.cli --seeds 2026,2027,2028 --compare --output artifacts/my-comparison
```

输出目录中的已有单次实验不会被覆盖；重复执行时选一个新目录。可用 `--config 文件.json` 提供与界面字段相同的配置。

## 目录

- `app/scene.py`：合成场景、设施和任务定义。
- `app/geometry.py`：空间查询、杆件／机体扫掠检查。
- `app/planning.py`：基础三维 A*；旧版几何系缆更新保留用于对照。
- `app/physics.py`：ROV 受力积分、偏航及弹性悬链线求解。
- `app/simulation.py`：任务、诊断、复检、回收和转场的共同执行核心。
- `app/server.py`：静态资源、后台运行和历史结果 API。
- `app/cli.py`：批量运行入口。
- `web/`：三维界面；场景显示和后端使用同一份对象数据。
- `tests/`：核心验证。
- `artifacts/runs/`：服务器保存的实验；`artifacts/batch-*`：批量对比。
- `docs/模型与参数.md`：假设、参数、初步文献与模型边界。
- [ROV 与系缆受力模型](docs/ROV与系缆受力模型.md)和[视角操作与提前制动](docs/视角操作与提前制动.md)介绍建模假设和控制方法。
- `THIRD_PARTY_NOTICES.md`：代码参考与许可说明。

## 如何加入自己的规划方法

当前两种策略共用几何 A*，区别在于是否先试算系缆并尝试回退。它们不是论文创新算法。

在 `app/planning.py` 中增加一个普通 Python 函数，读取 `scene`、当前位置和任务，返回路径点；在 `app/simulation.py` 选择它。执行器仍负责碰撞、缆长检查和事件记录。任务排序目前通过同文件中的 `pending.sort` 实现，可以替换为新的任务规划逻辑。无需调用 TopoWing 服务。

## 适用范围

这是 **MVP / 研究演示原型**，尚不是经过海试或第三方验证的工程仿真器。新版在静水下求解 ROV 平移动力学和准静态弹性系缆，尚无缆惯性、海流、设施接触摩擦或真实打结模型；不模拟传感器成像或真实表面覆盖。当前指标验证的是本简化模型内的作业行为，不能解释为真实设备的安全保证或论文算法优越性证据。

## 三维场景

- “全景”“母船”“岸基中心”等视角均使用同一场景。拖动旋转，滚轮缩放，右键或按住 Shift 拖动可平移观察中心。点击“大屏”可扩展画面，按 Esc 退出。
- 正常视角下海缆入泥后被海床遮挡。打开“海缆透视”可查看 5 条集电支路与送出线路。蓝色表示集电缆，橙色表示送出缆，黄色表示 ROV 系缆，青色表示已走轨迹。

海缆连接依据 [NYSERDA 的海上风电组成说明](https://www.nyserda.ny.gov/All-Programs/Offshore-Wind/About-Offshore-Wind/Offshore-Wind-101)，海陆过渡参考 [Ørsted 登陆施工说明](https://us.orsted.com/offshore-wind/offshore-wind-farm-construction/bringing-wind-power-ashore)。本场景的 1.2 m 埋深、约 3 km 岸线距离、路线和建筑布局是演示假设，不代表真实场址设计。没有模拟电网潮流、土壤、电缆热效应或海浪对母船的动力响应。

### 三维场景细化与画面对照（2026-12-12）

打开[五组场景对照](http://127.0.0.1:8092/comparison/index.html)，拖动分隔线可比较更新前后的浏览器截图。远程访问时使用当前服务器地址和同一路径。对照页的图片独立加载，三维主页面无需下载这些截图。

- 全景沿用原来的取景和 25 台单桩风机布局。点击汇总的巡检点标记进入水下，近景按遮挡关系显示具体点位和引线。桩体背侧的点位需旋转镜头或从巡检任务列表定位。
- 海面通过镜像相机绘制船体和设施倒影。水下的海面、地形和设施共用随观察方向变化的远景颜色。桩脚抛石贴合海床三角网格，并按保护管出口的方向留出空隙。
- 母船保留 45 × 14 米船体和贯通月池。风机叶片的镜头碰撞范围随转角更新。岸基中心补充运维码头、地面设施与岸滩植被。
- 海面波动、水下光照、叶轮转速和岸线均为展示用的近似。抛石、植被与设备小构件作为外观细节，不参与 ROV 避障和系缆受力计算。已有实验记录及其计算结果保持原样。
